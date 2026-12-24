import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { revalidateFields } from "@/lib/cache"
import { isAdmin } from "@/lib/permissions"
import { moveDriveFile } from "@/lib/drive"
import { visibleArticles } from "@/lib/access"
import { isInFieldFolder } from "@/lib/storage"
import { executeRename } from "@/lib/fieldActions"

type Params = { params: Promise<{ id: string }> }

export async function POST(_req: Request, { params }: Params) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id: logId } = await params

  const { data: entry } = await supabase
    .from("activity_log")
    .select("id, action_type, actor_id, field_id, article_id, old_value, new_value, undone_at")
    .eq("id", logId)
    .single()

  if (!entry) return NextResponse.json({ error: "Log kaydı bulunamadı" }, { status: 404 })

  const canUndo = isAdmin(session.user.email) || entry.actor_id === session.user.id
  if (!canUndo) return NextResponse.json({ error: "Bu işlemi yalnızca yapan kişi veya admin geri alabilir" }, { status: 403 })

  if (entry.undone_at) return NextResponse.json({ error: "Bu işlem zaten geri alındı" }, { status: 409 })

  if (entry.action_type === "undo_rename" || entry.action_type === "undo_move") {
    return NextResponse.json({ error: "Geri alma işlemleri tekrar geri alınamaz" }, { status: 409 })
  }

  const oldVal = entry.old_value as Record<string, unknown>
  const newVal = entry.new_value as Record<string, unknown>

  if (entry.action_type === "rename") {
    if (!entry.field_id) return NextResponse.json({ error: "Alan bulunamadı (silindi)" }, { status: 410 })

    // Stale check: if field was renamed again since this log entry, refuse
    const { data: field } = await supabase.from("fields").select("name").eq("id", entry.field_id).single()
    if (!field) return NextResponse.json({ error: "Alan silindi, geri alma yapılamaz" }, { status: 410 })
    if (field.name !== newVal.name) {
      return NextResponse.json({
        error: `Alan bu işlemden sonra "${field.name}" olarak tekrar değiştirilmiş. Güncel durumu ezmemek için geri alma reddedildi.`,
      }, { status: 409 })
    }

    // Mark undone FIRST to prevent duplicate-undo race condition
    const { data: marked, error: markErr } = await supabase
      .from("activity_log")
      .update({ undone_at: new Date().toISOString(), undone_by: session.user.id })
      .eq("id", logId)
      .is("undone_at", null) // only if not already undone
      .select("id")
    if (markErr || !marked?.length) return NextResponse.json({ error: "Bu işlem zaten geri alınıyor" }, { status: 409 })

    const result = await executeRename(entry.field_id, oldVal.name as string)
    if ("error" in result) {
      // Roll back the undone_at mark
      await supabase.from("activity_log").update({ undone_at: null, undone_by: null }).eq("id", logId)
      return NextResponse.json({ error: result.error }, { status: 500 })
    }

    const { data: undoEntry } = await supabase.from("activity_log").insert({
      action_type: "undo_rename",
      actor_id: session.user.id,
      field_id: entry.field_id,
      old_value: { name: String(newVal.name) },
      new_value: { name: String(oldVal.name) },
      undo_log_id: logId,
    }).select("id").single()

    revalidateFields()
    return NextResponse.json({ ok: true, undo_log_id: undoEntry?.id })
  }

  if (entry.action_type === "move") {
    if (!entry.article_id) return NextResponse.json({ error: "Makale bulunamadı (silindi)" }, { status: 410 })

    const { data: article } = await (await visibleArticles(session.user.id))
      .select("*").eq("id", entry.article_id).maybeSingle()

    if (!article) return NextResponse.json({ error: "Makale silindi, geri alma yapılamaz" }, { status: 410 })

    // Stale check: article must still be in the field it was moved TO
    if (article.field_id !== newVal.field_id) {
      return NextResponse.json({
        error: "Makale bu işlemden sonra tekrar taşınmış. Güncel durumu ezmemek için geri alma reddedildi.",
      }, { status: 409 })
    }

    // Hedef alan (eski konum) hâlâ var mı?
    const { data: targetField } = await supabase
      .from("fields")
      .select("id, name, drive_folder_id")
      .eq("id", oldVal.field_id as string)
      .single()
    if (!targetField) {
      return NextResponse.json({
        error: "Makalenin geri taşınacağı alan artık mevcut değil.",
      }, { status: 410 })
    }

    // Mark undone FIRST to prevent duplicate-undo race condition
    const { data: marked, error: markErr } = await supabase
      .from("activity_log")
      .update({ undone_at: new Date().toISOString(), undone_by: session.user.id })
      .eq("id", logId)
      .is("undone_at", null)
      .select("id")
    if (markErr || !marked?.length) return NextResponse.json({ error: "Bu işlem zaten geri alınıyor" }, { status: 409 })

    // Move Drive file back
    const oldDriveFolder = targetField.drive_folder_id ?? (oldVal.drive_parent_folder_id as string | null)
    const newDriveFolder = newVal.drive_parent_folder_id as string | null
    if (isInFieldFolder(article) && article.drive_file_id && oldDriveFolder && newDriveFolder) {
      try {
        await moveDriveFile(article.drive_file_id, oldDriveFolder, newDriveFolder)
      } catch (err) {
        await supabase.from("activity_log").update({ undone_at: null, undone_by: null }).eq("id", logId)
        return NextResponse.json({ error: `Drive geri taşıma hatası: ${String(err)}` }, { status: 500 })
      }
    }

    const newPath = oldVal.drive_folder_path as string

    const { error: dbError } = await supabase
      .from("articles")
      .update({ field_id: oldVal.field_id as string, drive_folder_path: newPath })
      .eq("id", entry.article_id)

    if (dbError) {
      // Drive moved but DB failed — critical
      return NextResponse.json({ error: `KRİTİK: Drive geri taşındı ama DB güncellenemedi: ${dbError.message}` }, { status: 500 })
    }

    const { data: undoEntry } = await supabase.from("activity_log").insert({
      action_type: "undo_move",
      actor_id: session.user.id,
      article_id: entry.article_id,
      old_value: newVal as import("@/types/database").Json,
      new_value: oldVal as import("@/types/database").Json,
      undo_log_id: logId,
    }).select("id").single()

    // Revalidate article detail page
    const { revalidatePath } = await import("next/cache")
    revalidatePath(`/articles/${entry.article_id}`)

    return NextResponse.json({ ok: true, undo_log_id: undoEntry?.id })
  }

  return NextResponse.json({ error: "Bilinmeyen işlem türü" }, { status: 400 })
}

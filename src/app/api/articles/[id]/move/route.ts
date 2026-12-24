import { NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { moveDriveFile } from "@/lib/drive"
import { visibleArticles } from "@/lib/access"
import { isInFieldFolder } from "@/lib/storage"

type Params = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: Params) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { id } = await params

  const body = await request.json() as { field_id?: string }
  const newFieldId = body.field_id?.trim()
  if (!newFieldId) return NextResponse.json({ error: "Hedef alan gerekli" }, { status: 400 })

  const { data: article } = await (await visibleArticles(session.user.id)).select("*").eq("id", id).maybeSingle()

  if (!article) return NextResponse.json({ error: "Makale bulunamadı" }, { status: 404 })

  // Everyone can move articles — no canMove guard.
  // Permission model: herkes yapabilir, sadece bildirim gider.

  if (article.field_id === newFieldId) return NextResponse.json({ ok: true })

  const { data: sourceField } = await supabase.from("fields").select("drive_folder_id").eq("id", article.field_id).single()
  const { data: targetField } = await supabase
    .from("fields")
    .select("id, name, drive_folder_id, parent_id")
    .eq("id", newFieldId)
    .single()

  if (!targetField) return NextResponse.json({ error: "Hedef alan bulunamadı" }, { status: 404 })

  // A public article's file moves along, if both folders exist
  if (isInFieldFolder(article) && article.drive_file_id && sourceField?.drive_folder_id && targetField.drive_folder_id) {
    try {
      await moveDriveFile(
        article.drive_file_id,
        targetField.drive_folder_id,
        sourceField.drive_folder_id
      )
    } catch (err) {
      return NextResponse.json({ error: `Drive taşıma hatası: ${String(err)}` }, { status: 500 })
    }
  }

  // Compute new drive_folder_path
  let parentName: string | null = null
  if (targetField.parent_id) {
    const { data: p } = await supabase.from("fields").select("name").eq("id", targetField.parent_id).single()
    parentName = p?.name ?? null
  }
  const newPath = parentName ? `${parentName} / ${targetField.name}` : targetField.name

  const { error: dbError } = await supabase
    .from("articles")
    .update({ field_id: newFieldId, drive_folder_path: newPath })
    .eq("id", id)

  if (dbError) {
    return NextResponse.json({
      error: `KRİTİK: Drive dosyası taşındı ama DB güncellenemedi (${dbError.message}). Drive'da dosyayı eski klasöre geri taşıyın.`,
    }, { status: 500 })
  }

  // Log the move
  await supabase.from("activity_log").insert({
    action_type: "move",
    actor_id: session.user.id,
    article_id: id,
    old_value: {
      field_id: article.field_id,
      drive_folder_path: article.drive_folder_path,
      drive_parent_folder_id: sourceField?.drive_folder_id ?? null,
    },
    new_value: {
      field_id: newFieldId,
      drive_folder_path: newPath,
      drive_parent_folder_id: targetField.drive_folder_id ?? null,
    },
  })

  // Informational notification to the uploader (if someone else moved it)
  if (article.added_by && article.added_by !== session.user.id) {
    await supabase.from("notifications").insert({
      user_id: article.added_by,
      type: "article_moved",
      actor_id: session.user.id,
      article_id: id,
    }).select()
    // Ignore insert errors — notification failure must not fail the move
  }

  // Revalidate the article detail server component
  revalidatePath(`/articles/${id}`)

  return NextResponse.json({ ok: true, drive_folder_path: newPath })
}

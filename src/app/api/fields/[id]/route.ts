import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { revalidateFields } from "@/lib/cache"
import { deleteFileFromDrive } from "@/lib/drive"
import { isAdmin } from "@/lib/permissions"
import { executeRename } from "@/lib/fieldActions"

type Params = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: Params) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  const body = await request.json() as { name?: string }
  const trimmedName = body.name?.trim() ?? ""

  if (!trimmedName) return NextResponse.json({ error: "Alan adı boş olamaz" }, { status: 400 })

  const { data: field } = await supabase
    .from("fields")
    .select("id, name, drive_folder_id, parent_id, created_by")
    .eq("id", id)
    .single()

  if (!field) return NextResponse.json({ error: "Alan bulunamadı" }, { status: 404 })

  // Everyone can rename — no canRename guard.
  // Permission model: herkes yapabilir, sadece bildirim gider.

  if (trimmedName === field.name) return NextResponse.json(field)

  // Sibling collision check
  let siblingQuery = supabase.from("fields").select("id").eq("name", trimmedName).neq("id", id)
  if (field.parent_id) siblingQuery = siblingQuery.eq("parent_id", field.parent_id)
  else siblingQuery = siblingQuery.is("parent_id", null)
  const { data: sibling } = await siblingQuery.maybeSingle()
  if (sibling) {
    return NextResponse.json(
      { error: `"${trimmedName}" adında bir alan bu seviyede zaten mevcut` },
      { status: 409 }
    )
  }

  // Block if a pending move_up_delete action is in progress for this field
  const { data: pendingDelete } = await supabase
    .from("pending_field_actions")
    .select("id")
    .eq("field_id", id)
    .eq("status", "pending")
    .eq("action_type", "move_up_delete")
    .maybeSingle()
  if (pendingDelete) {
    return NextResponse.json(
      { error: "Bu alan için bekleyen bir taşı-ve-sil işlemi var, önce tamamlanmalı" },
      { status: 409 }
    )
  }

  const result = await executeRename(id, trimmedName)
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: 500 })

  // Log the rename
  await supabase.from("activity_log").insert({
    action_type: "rename",
    actor_id: session.user.id,
    field_id: id,
    old_value: { name: field.name },
    new_value: { name: trimmedName },
  })

  // Informational notification to the creator (if someone else renamed it)
  if (field.created_by && field.created_by !== session.user.id) {
    await supabase.from("notifications").insert({
      user_id: field.created_by,
      type: "field_renamed",
      actor_id: session.user.id,
    }).select()
    // Ignore insert errors — notification failure must not fail the rename
  }

  revalidateFields()
  return NextResponse.json({ ok: true, name: trimmedName })
}

export async function DELETE(_req: Request, { params }: Params) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const { data: field } = await supabase
    .from("fields")
    .select("id, name, drive_folder_id, parent_id, created_by")
    .eq("id", id)
    .single()

  if (!field) return NextResponse.json({ error: "Alan bulunamadı" }, { status: 404 })

  // Everyone can delete — no canDelete guard.
  // (Empty field with no articles and no children = anyone can remove it.)

  // Block deletion if there is a PENDING field action for this field
  const { data: existingPending } = await supabase
    .from("pending_field_actions")
    .select("id")
    .eq("field_id", id)
    .eq("status", "pending")
    .maybeSingle()
  if (existingPending) {
    return NextResponse.json(
      { error: "Bu alan için bekleyen bir işlem var, önce iptal edin veya tamamlanmasını bekleyin" },
      { status: 409 }
    )
  }

  // Block deletion if this field still has articles
  const { count: articleCount, error: articleCountError } = await supabase
    .from("articles")
    .select("id", { count: "exact", head: true })
    .eq("field_id", id)

  if ((articleCount ?? 0) > 0) {
    return NextResponse.json(
      { error: "Bu alanda makale var (sizin göremediğiniz gizli makaleler de olabilir), önce makaleleri silin veya \"Taşı ve Sil\" işlemini kullanın" },
      { status: 400 }
    )
  }

  // Block deletion if this field has sub-fields
  const { count: childCount, error: childCountError } = await supabase
    .from("fields")
    .select("id", { count: "exact", head: true })
    .eq("parent_id", id)

  // The Drive folder is deleted permanently below; never proceed on a failed check.
  if (articleCountError || childCountError) {
    return NextResponse.json({ error: "Alanın boş olduğu doğrulanamadı, tekrar deneyin" }, { status: 503 })
  }

  if ((childCount ?? 0) > 0) {
    return NextResponse.json(
      { error: "Bu alanın alt alanları var, önce alt alanları silin veya \"Taşı ve Sil\" işlemini kullanın" },
      { status: 400 }
    )
  }

  // Delete Drive folder — 404 handled gracefully in deleteFileFromDrive
  if (field.drive_folder_id) {
    await deleteFileFromDrive(field.drive_folder_id)
  }

  // Remove all pending_field_actions for this field first (FK guard, migration 013
  // adds ON DELETE CASCADE but may not be applied yet)
  await supabase.from("pending_field_actions").delete().eq("field_id", id)

  const { error: deleteError } = await supabase.from("fields").delete().eq("id", id)
  if (deleteError) return NextResponse.json({ error: deleteError.message }, { status: 500 })

  // Log the deletion
  await supabase.from("activity_log").insert({
    action_type: "field_move_up_delete",
    actor_id: session.user.id,
    field_id: null,
    old_value: { field_id: id, field_name: field.name, parent_field_id: field.parent_id, direct_article_count: 0, direct_child_count: 0 },
    new_value: {},
  })

  revalidateFields()

  return NextResponse.json({ ok: true })
}

import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, jsonBody, must, route } from "@/lib/api"
import { revalidateFields } from "@/lib/cache"
import { collectSubtreeFieldIds, refreshArticlePaths } from "@/lib/fieldActions"
import { createDriveFolder, moveToDriveFolder } from "@/lib/drive"

// PATCH { parent_id: string | null } — move a field (with everything below it)
// under another field, or to the top level. Same permission model as rename.
export const PATCH = route<{ id: string }>(async ({ request, params: { id }, userId }) => {
  const body = await jsonBody(request)
  const parentId = body.parent_id
  if (parentId !== null && typeof parentId !== "string") throw new ApiError(400, "Hedef alan gerekli")

  const field = must(await supabase
    .from("fields").select("id, name, parent_id, drive_folder_id").eq("id", id).single())
  if (field.parent_id === parentId) return NextResponse.json({ ok: true })

  if (parentId && (await collectSubtreeFieldIds(id)).includes(parentId)) {
    throw new ApiError(400, "Bir alan kendisinin veya alt alanının içine taşınamaz")
  }

  const parent = parentId
    ? must(await supabase.from("fields").select("id, name, parent_id, drive_folder_id").eq("id", parentId).single())
    : null

  const siblings = supabase.from("fields").select("id").eq("name", field.name).neq("id", id)
  const collision = must(await (parentId ? siblings.eq("parent_id", parentId) : siblings.is("parent_id", null)))
  if (collision.length > 0) throw new ApiError(409, `Hedefte "${field.name}" adında bir alan zaten var`)

  const pending = must(await supabase
    .from("pending_field_actions").select("id").eq("status", "pending")
    .in("field_id", parentId ? [id, parentId] : [id]))
  if (pending.length > 0) throw new ApiError(409, "Bu alan için bekleyen bir işlem var, önce tamamlanmalı")

  let undoDrive: (() => Promise<void>) | null = null
  if (field.drive_folder_id) {
    const root = process.env.DRIVE_ROOT_FOLDER_ID!
    let targetFolder = parent ? parent.drive_folder_id : root
    if (parent && !targetFolder) {
      // Seeded or legacy field without a folder: create it where it belongs.
      const grandparent = parent.parent_id
        ? must(await supabase.from("fields").select("drive_folder_id").eq("id", parent.parent_id).single())
        : null
      targetFolder = await createDriveFolder(parent.name, grandparent?.drive_folder_id ?? root)
      must(await supabase.from("fields").update({ drive_folder_id: targetFolder }).eq("id", parent.id).select("id"))
    }
    undoDrive = await moveToDriveFolder(field.drive_folder_id, targetFolder!)
  }

  const { error } = await supabase.from("fields").update({ parent_id: parentId }).eq("id", id)
  if (error) {
    await undoDrive?.()
    throw new Error(error.message)
  }

  await refreshArticlePaths(id)
  await supabase.from("activity_log").insert({
    action_type: "field_move",
    actor_id: userId,
    field_id: id,
    old_value: { name: field.name, parent_id: field.parent_id },
    new_value: { name: field.name, parent_id: parentId, parent_name: parent?.name ?? null },
  })

  revalidateFields()
  return NextResponse.json({ ok: true })
})

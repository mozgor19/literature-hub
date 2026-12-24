import { supabase } from "@/lib/supabase"
import { driveRoot, moveDriveFile, deleteFileFromDrive } from "@/lib/drive"
import { isInFieldFolder } from "@/lib/storage"

type FlatField = { id: string; name: string; parent_id: string | null; drive_folder_id: string | null }

/** All field IDs in the subtree rooted at fieldId (BFS, inclusive). */
export async function collectSubtreeFieldIds(fieldId: string): Promise<string[]> {
  const { data } = await supabase.from("fields").select("id, parent_id")
  if (!data) return [fieldId]
  const byParent: Record<string, string[]> = {}
  for (const f of data) {
    if (f.parent_id) {
      byParent[f.parent_id] ??= []
      byParent[f.parent_id].push(f.id)
    }
  }
  const result = new Set([fieldId])
  // A Set also visits items added while iterating, and cannot loop on a cycle.
  for (const id of result) {
    for (const child of byParent[id] ?? []) result.add(child)
  }
  return [...result]
}

/** Analyze articles in the subtree, split by owner. */
export async function analyzeSubtreeOwnership(
  fieldId: string,
  requestingUserId: string
): Promise<{
  ownCount: number
  otherOwners: Array<{ user_id: string; name: string | null; email: string; count: number }>
}> {
  const subtreeIds = await collectSubtreeFieldIds(fieldId)
  const { data: articles } = await supabase
    .from("articles")
    .select("added_by")
    .in("field_id", subtreeIds)

  if (!articles?.length) return { ownCount: 0, otherOwners: [] }

  const otherIds = new Set(
    articles.filter((a) => a.added_by && a.added_by !== requestingUserId).map((a) => a.added_by!)
  )
  const ownCount = articles.filter((a) => !a.added_by || a.added_by === requestingUserId).length

  if (!otherIds.size) return { ownCount, otherOwners: [] }

  const { data: users } = await supabase.from("users").select("id, name, email").in("id", [...otherIds])
  const countByUser = articles.reduce<Record<string, number>>((acc, a) => {
    if (a.added_by && a.added_by !== requestingUserId) acc[a.added_by] = (acc[a.added_by] ?? 0) + 1
    return acc
  }, {})
  const otherOwners = (users ?? []).map((u) => ({
    user_id: u.id,
    name: u.name,
    email: u.email,
    count: countByUser[u.id] ?? 0,
  }))
  return { ownCount, otherOwners }
}

/** Dry-run info returned to the client before any move is attempted. */
export interface MoveUpDeletePreview {
  directArticleCount: number
  directChildCount: number
  totalArticleCount: number
  parentFieldName: string
  ownCount: number
  otherOwners: Array<{ user_id: string; name: string | null; email: string; count: number }>
}

/** Build a dry-run preview without touching anything. */
export async function buildMoveUpDeletePreview(
  fieldId: string,
  requestingUserId: string
): Promise<MoveUpDeletePreview | { error: string }> {
  const { data: field } = await supabase.from("fields").select("id, name, parent_id").eq("id", fieldId).single()
  if (!field?.parent_id) return { error: "Ana alanların içeriği taşınamaz; önce içeriği manuel olarak taşıyın." }

  const { data: parentField } = await supabase.from("fields").select("name").eq("id", field.parent_id).single()
  if (!parentField) return { error: "Üst alan bulunamadı." }

  const { count: directArticleCount } = await supabase
    .from("articles").select("id", { count: "exact", head: true }).eq("field_id", fieldId)

  const { count: directChildCount } = await supabase
    .from("fields").select("id", { count: "exact", head: true }).eq("parent_id", fieldId)

  const subtreeIds = await collectSubtreeFieldIds(fieldId)
  const { count: totalArticleCount } = await supabase
    .from("articles").select("id", { count: "exact", head: true }).in("field_id", subtreeIds)

  const ownership = await analyzeSubtreeOwnership(fieldId, requestingUserId)

  return {
    directArticleCount: directArticleCount ?? 0,
    directChildCount: directChildCount ?? 0,
    totalArticleCount: totalArticleCount ?? 0,
    parentFieldName: parentField.name,
    ownCount: ownership.ownCount,
    otherOwners: ownership.otherOwners,
  }
}

type ExecuteResult =
  | { ok: true }
  | { error: string; partial: boolean; details: string }

/**
 * Execute the move-up-delete atomically:
 *   1. Move Drive files/folders to parent (with rollback on Drive failure)
 *   2. Update DB (articles re-parented, children re-parented)
 *   3. Delete Drive folder (best-effort — 404 is fine)
 *   4. Delete the field row
 *
 * If the Drive steps fail the function rolls back Drive and returns an error
 * without touching the DB. DB updates happen only after all Drive moves succeed.
 */
export async function executeMoveUpDelete(
  fieldId: string,
  actorId?: string
): Promise<ExecuteResult> {
  const { data: field } = await supabase
    .from("fields")
    .select("id, name, parent_id, drive_folder_id")
    .eq("id", fieldId)
    .single() as { data: FlatField | null }

  if (!field) return { error: "Alan bulunamadı", partial: false, details: "" }
  if (!field.parent_id) {
    return { error: "Ana alanların içeriği taşınamaz.", partial: false, details: "" }
  }

  const { data: parentField } = await supabase
    .from("fields")
    .select("id, name, drive_folder_id, parent_id")
    .eq("id", field.parent_id)
    .single() as { data: FlatField | null }

  if (!parentField) return { error: "Üst alan bulunamadı", partial: false, details: "" }

  const targetDriveFolderId = parentField.drive_folder_id ?? await driveRoot()
  const sourceDriveFolderId = field.drive_folder_id

  const { data: directArticles, error: articlesError } = await supabase
    .from("articles")
    .select("*")
    .eq("field_id", fieldId)

  const { data: directChildren, error: childrenError } = await supabase
    .from("fields")
    .select("id, name, drive_folder_id")
    .eq("parent_id", fieldId)

  // An unread list would look like an empty field, and the source folder
  // (with its files) would then be deleted.
  if (articlesError || childrenError) {
    return { error: "Alan içeriği okunamadı, işlem yapılmadı.", partial: false, details: "" }
  }

  const movedArticleFiles: string[] = []
  const movedChildFolders: string[] = []

  // Move article PDF files
  for (const article of directArticles ?? []) {
    // A private article has its file elsewhere; only its field changes.
    if (!article.drive_file_id || !sourceDriveFolderId || !isInFieldFolder(article)) continue
    try {
      await moveDriveFile(article.drive_file_id, targetDriveFolderId, sourceDriveFolderId)
      movedArticleFiles.push(article.drive_file_id)
    } catch (err) {
      await attemptRollback(movedArticleFiles, sourceDriveFolderId, targetDriveFolderId)
      return { error: `Dosya taşıma hatası: ${String(err)}`, partial: false, details: "Başarılı taşımalar geri alındı." }
    }
  }

  // Move child field Drive folders
  for (const child of directChildren ?? []) {
    if (!child.drive_folder_id || !sourceDriveFolderId) continue
    try {
      await moveDriveFile(child.drive_folder_id, targetDriveFolderId, sourceDriveFolderId)
      movedChildFolders.push(child.drive_folder_id)
    } catch (err) {
      await attemptRollback(movedArticleFiles, sourceDriveFolderId, targetDriveFolderId)
      await attemptRollback(movedChildFolders, sourceDriveFolderId, targetDriveFolderId)
      return { error: `Klasör taşıma hatası: ${String(err)}`, partial: false, details: "Başarılı taşımalar geri alındı." }
    }
  }

  // All Drive moves verified → update DB
  const { data: allFieldsFlat } = await supabase.from("fields").select("id, name, parent_id")
  const byId = Object.fromEntries((allFieldsFlat ?? []).map((f) => [f.id, f]))

  if ((directArticles ?? []).length > 0) {
    const grandparent = parentField.parent_id ? byId[parentField.parent_id] : null
    const newPath = grandparent ? `${grandparent.name} / ${parentField.name}` : parentField.name
    const { error } = await supabase
      .from("articles")
      .update({ field_id: field.parent_id, drive_folder_path: newPath })
      .eq("field_id", fieldId)
    if (error) {
      await attemptRollback([...movedArticleFiles, ...movedChildFolders], sourceDriveFolderId!, targetDriveFolderId)
      return { error: `Makaleler güncellenemedi: ${error.message}`, partial: false, details: "Drive taşımaları geri alındı." }
    }
  }

  for (const child of directChildren ?? []) {
    await supabase
      .from("articles")
      .update({ drive_folder_path: `${parentField.name} / ${child.name}` })
      .eq("field_id", child.id)
  }
  if ((directChildren ?? []).length > 0) {
    const { error } = await supabase.from("fields").update({ parent_id: field.parent_id }).eq("parent_id", fieldId)
    if (error) {
      return {
        error: `Alt alanlar güncellenemedi: ${error.message}`,
        partial: true,
        details: "İçerik üst alana taşındı; alan silinmedi.",
      }
    }
  }

  // Remove all pending_field_actions for this field first (FK guard, migration 013
  // adds ON DELETE CASCADE but may not be applied yet on all envs)
  await supabase.from("pending_field_actions").delete().eq("field_id", fieldId)

  const { error: deleteErr } = await supabase.from("fields").delete().eq("id", fieldId)
  if (deleteErr) {
    return {
      error: `Drive işlemi tamamlandı ama alan DB'den silinemedi: ${deleteErr.message}`,
      partial: true,
      details: "Drive'daki taşıma geçerli; alanı manuel olarak silin.",
    }
  }

  // Delete the now-empty Drive folder last (best-effort): an article added to the
  // field meanwhile makes the row delete above fail, which keeps its file safe.
  if (sourceDriveFolderId) {
    try {
      await deleteFileFromDrive(sourceDriveFolderId)
    } catch (err) {
      console.error("Source Drive folder deletion failed (non-fatal):", err)
    }
  }

  // Log the operation
  await supabase.from("activity_log").insert({
    action_type: "field_move_up_delete",
    actor_id: actorId ?? "system",
    field_id: null,
    old_value: {
      field_id: fieldId,
      field_name: field.name,
      parent_field_id: field.parent_id,
      direct_article_count: (directArticles ?? []).length,
      direct_child_count: (directChildren ?? []).length,
    },
    new_value: { merged_into_field_id: field.parent_id },
  })

  return { ok: true }
}

async function attemptRollback(
  fileIds: string[],
  originalParent: string,
  movedTo: string
): Promise<void> {
  for (const fileId of fileIds) {
    try {
      await moveDriveFile(fileId, originalParent, movedTo)
    } catch (err) {
      console.error(`ROLLBACK BAŞARISIZ ${fileId}:`, err)
    }
  }
}

/**
 * Expire overdue pending actions for a field and notify initiators.
 * Called lazily before checking for existing pending actions.
 */
export async function expireOverduePendingActions(fieldId: string): Promise<void> {
  const now = new Date().toISOString()
  const { data: expired } = await supabase
    .from("pending_field_actions")
    .select("id, initiated_by")
    .eq("field_id", fieldId)
    .eq("status", "pending")
    .lt("expires_at", now)

  if (!expired?.length) return

  const ids = expired.map((e) => e.id)
  const { error: expireError } = await supabase
    .from("pending_field_actions")
    .update({ status: "expired", completed_at: now })
    .in("id", ids)
  if (expireError) {
    // Before migration 015 the CHECK constraint has no 'expired' value.
    const { error } = await supabase
      .from("pending_field_actions")
      .update({ status: "cancelled", completed_at: now })
      .in("id", ids)
    if (error) return
  }

  const notifications = expired.map((e) => ({
    user_id: e.initiated_by,
    type: "field_action_expired",
    actor_id: e.initiated_by,
    pending_action_id: e.id,
  }))
  if (notifications.length > 0) {
    await supabase.from("notifications").insert(notifications)
  }
}

/** Create a pending action and send notifications to affected article owners. */
export async function createPendingAction(
  fieldId: string,
  actionType: "move_up_delete" | "rename",
  initiatedBy: string,
  newName: string | null,
  otherOwnerIds: string[]
): Promise<string> {
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
  const { data: action, error } = await supabase
    .from("pending_field_actions")
    .insert({ action_type: actionType, field_id: fieldId, initiated_by: initiatedBy, new_name: newName, expires_at: expiresAt })
    .select("id")
    .single()

  if (error || !action) throw new Error(error?.message ?? "Pending action oluşturulamadı")

  const actionId = action.id

  if (otherOwnerIds.length > 0) {
    await supabase.from("pending_field_action_approvals").insert(
      otherOwnerIds.map((uid) => ({ action_id: actionId, approver_id: uid }))
    )

    await supabase.from("notifications").insert(
      otherOwnerIds.map((uid) => ({
        user_id: uid,
        type: "field_action_approval_request",
        actor_id: initiatedBy,
        pending_action_id: actionId,
      }))
    )
  }

  return actionId
}

/** After all approvals come in, execute the pending action. */
export async function finalizeApprovedAction(
  actionId: string
): Promise<ExecuteResult> {
  const { data: action } = await supabase
    .from("pending_field_actions")
    .select("id, action_type, field_id, initiated_by, new_name")
    .eq("id", actionId)
    .single()

  if (!action) return { error: "Bekleyen işlem bulunamadı", partial: false, details: "" }

  let result: ExecuteResult
  if (action.action_type === "move_up_delete") {
    result = await executeMoveUpDelete(action.field_id, action.initiated_by)
  } else {
    result = await executeRename(action.field_id, action.new_name!)
  }

  const newStatus = "ok" in result ? "completed" : "cancelled"
  await supabase
    .from("pending_field_actions")
    .update({ status: newStatus, completed_at: new Date().toISOString() })
    .eq("id", actionId)

  await supabase.from("notifications").insert({
    user_id: action.initiated_by,
    type: "ok" in result ? "field_action_approved" : "field_action_rejected",
    actor_id: action.initiated_by,
    // A completed move-up-delete removes the field, and the action row with it.
    pending_action_id: "ok" in result && action.action_type === "move_up_delete" ? null : actionId,
  })

  return result
}

/** Recompute the stored "parent / field" path of articles in a field and its direct children. */
export async function refreshArticlePaths(fieldId: string): Promise<void> {
  const { data: fields } = await supabase.from("fields").select("id, name, parent_id")
  const byId = new Map((fields ?? []).map((f) => [f.id, f]))
  const affected = (fields ?? []).filter((f) => f.id === fieldId || f.parent_id === fieldId)
  await Promise.all(affected.map((f) => {
    const parent = f.parent_id ? byId.get(f.parent_id) : null
    return supabase
      .from("articles")
      .update({ drive_folder_path: parent ? `${parent.name} / ${f.name}` : f.name })
      .eq("field_id", f.id)
  }))
}

/** Rename a field by ID — used internally after approval or directly. */
export async function executeRename(
  fieldId: string,
  newName: string
): Promise<ExecuteResult> {
  const { data: field } = await supabase
    .from("fields")
    .select("id, name, drive_folder_id, parent_id, created_by")
    .eq("id", fieldId)
    .single() as { data: (FlatField & { created_by: string | null }) | null }

  if (!field) return { error: "Alan bulunamadı", partial: false, details: "" }

  if (field.drive_folder_id) {
    const { renameDriveFile } = await import("@/lib/drive")
    try {
      await renameDriveFile(field.drive_folder_id, newName)
    } catch (err) {
      return { error: `Drive klasörü yeniden adlandırılamadı: ${String(err)}`, partial: false, details: "" }
    }
  }

  const { error: dbError } = await supabase.from("fields").update({ name: newName }).eq("id", fieldId)
  if (dbError) {
    const msg = `KRİTİK: Drive "${newName}" olarak yeniden adlandırıldı ama DB güncellenemedi (${dbError.message}). Drive klasörünü "${field.name}" olarak geri adlandırın.`
    console.error(msg)
    return { error: msg, partial: true, details: "Drive zaten yeniden adlandırıldı." }
  }

  let parentName: string | null = null
  if (field.parent_id) {
    const { data: p } = await supabase.from("fields").select("name").eq("id", field.parent_id).single()
    parentName = p?.name ?? null
  }
  const newPath = parentName ? `${parentName} / ${newName}` : newName
  await supabase.from("articles").update({ drive_folder_path: newPath }).eq("field_id", fieldId)

  const { data: children } = await supabase.from("fields").select("id, name").eq("parent_id", fieldId)
  for (const child of children ?? []) {
    await supabase.from("articles").update({ drive_folder_path: `${newName} / ${child.name}` }).eq("field_id", child.id)
  }

  return { ok: true }
}

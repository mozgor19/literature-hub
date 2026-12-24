import { ApiError, must } from "@/lib/api"
import { decryptKey, encryptKey } from "@/lib/secret-box"
import {
  driveRoot,
  buildUserClient, createDriveFolder, deleteFileFromDrive, downloadDriveFile, driveFileInfo, moveToDriveFolder,
  trashDriveFile, uploadFileToDrive, type DriveClient,
} from "@/lib/drive"
import { supabase } from "@/lib/supabase"
import type { ArticleStorage } from "@/types/database"

/**
 * Where the PDF of an article is kept.
 *
 * Public articles are in the folder of their field, in the central Drive that is
 * shared with all members. A private article must not be there: its file goes to
 * the Drive its group or its uploader connected, or else to a closed folder of
 * the central account. Such files are opened through /api/articles/<id>/pdf,
 * which checks who is asking.
 */

const FOLDER_NAME = "Literature Hub"
const PRIVATE_FOLDER_NAME = "Literature Hub - Gizli makaleler"

export interface StoredFile {
  drive_file_id: string
  storage?: ArticleStorage
  drive_user_id?: string | null
}

/** A folder that a file can be put into. `client` is undefined for the central account. */
interface Place {
  storage: ArticleStorage
  drive_user_id: string | null
  folderId: string
  client?: DriveClient
}

export const pdfPath = (articleId: string) => `/api/articles/${articleId}/pdf`

/** Files in a field folder follow the field when it is moved or deleted; the others stay where they are. */
export const isInFieldFolder = (file: { storage?: ArticleStorage }) => (file.storage ?? "field") === "field"

// ── Drive connected by a member ──────────────────────────────────────────────

interface Connection { client: DriveClient; folderId: string }

async function loadConnection(userId: string): Promise<Connection | null> {
  const row = await supabase.from("drive_connections").select("encrypted_token, folder_id").eq("user_id", userId).maybeSingle()
  if (row.error) must({ data: null, error: row.error })
  if (!row.data) return null
  return { client: buildUserClient(decryptKey(row.data.encrypted_token, userId, "drive-tokens")), folderId: row.data.folder_id }
}

export async function connectDrive(userId: string, refreshToken: string): Promise<void> {
  const client = buildUserClient(refreshToken)
  const existing = await supabase.from("drive_connections").select("folder_id").eq("user_id", userId).maybeSingle()
  if (existing.error) must({ data: null, error: existing.error })
  let folderId = existing.data?.folder_id
  try {
    if (!folderId || (await driveFileInfo(folderId, client))?.trashed !== false) {
      folderId = await createDriveFolder(FOLDER_NAME, "root", client)
    }
  } catch (err) {
    console.error("Connecting a member's Drive failed:", err instanceof Error ? err.message : err)
    throw new ApiError(409, "Google Drive izni alınamadı. Çıkış yapıp yeniden giriş yapın ve izin ekranında Drive kutusunu işaretli bırakın.")
  }
  must(await supabase.from("drive_connections").upsert({
    user_id: userId, encrypted_token: encryptKey(refreshToken, userId, "drive-tokens"), folder_id: folderId,
  }).select("user_id"))
}

// ── Choosing a place ─────────────────────────────────────────────────────────

/** The Drive of a member as a place; null when there is none or Google refuses it. */
async function memberPlace(userId: string): Promise<Place | null> {
  try {
    const connection = await loadConnection(userId)
    if (!connection) return null
    let { folderId } = connection
    if ((await driveFileInfo(folderId, connection.client))?.trashed !== false) {
      folderId = await createDriveFolder(FOLDER_NAME, "root", connection.client)
      must(await supabase.from("drive_connections").update({ folder_id: folderId }).eq("user_id", userId).select("user_id"))
    }
    return { storage: "user", drive_user_id: userId, folderId, client: connection.client }
  } catch (err) {
    console.error("A member's Drive is not usable, the central private folder is used instead:", err instanceof Error ? err.message : err)
    return null
  }
}

/** The closed folder of the central account, created on first use. */
async function centralPrivatePlace(): Promise<Place> {
  const key = "private_drive_folder_id"
  const read = async () => {
    const { data, error } = await supabase.from("app_settings").select("value").eq("key", key).maybeSingle()
    if (error) must({ data: null, error })
    return data?.value
  }
  let folderId = await read()
  if (!folderId) {
    const created = await createDriveFolder(PRIVATE_FOLDER_NAME, "root")
    const { error } = await supabase.from("app_settings").insert({ key, value: created })
    if (error?.code === "23505") await deleteFileFromDrive(created) // another request was faster
    else if (error) must({ data: null, error })
    folderId = await read() ?? created
  }
  return { storage: "private", drive_user_id: null, folderId }
}

/** The Drive of the first group that has one, else the uploader's own (if given), else the central account. */
export async function privatePlace(uploaderId: string | null, spaceIds: string[]): Promise<Place> {
  const owners: string[] = []
  if (spaceIds.length > 0) {
    const spaces = must(await supabase.from("spaces").select("id, drive_user_id").in("id", spaceIds))
    for (const id of spaceIds) {
      const owner = spaces.find((space) => space.id === id)?.drive_user_id
      if (owner) owners.push(owner)
    }
  }
  for (const owner of new Set([...owners, ...(uploaderId ? [uploaderId] : [])])) {
    const place = await memberPlace(owner)
    if (place) return place
  }
  return centralPrivatePlace()
}

/** The Drive folder of a field, created (with that of its parent) if it is missing. */
export async function fieldPlace(fieldId: string): Promise<Place & { path: string }> {
  type Folder = { id: string; name: string; drive_folder_id: string | null }
  const read = async (id: string) => {
    const { data, error } = await supabase.from("fields").select("id, name, parent_id, drive_folder_id").eq("id", id).maybeSingle()
    if (error) must({ data: null, error })
    return data
  }
  const field = await read(fieldId)
  if (!field) throw new ApiError(404, "Alan bulunamadı")
  const parent = field.parent_id ? await read(field.parent_id) : null

  const folderOf = async (folder: Folder, parentId: string) => {
    if (folder.drive_folder_id) return folder.drive_folder_id
    const created = await createDriveFolder(folder.name, parentId)
    await supabase.from("fields").update({ drive_folder_id: created }).eq("id", folder.id)
    return created
  }
  const root = await driveRoot()
  const folderId = field.drive_folder_id
    ?? await folderOf(field, parent ? await folderOf(parent, root) : root)
  return {
    storage: "field", drive_user_id: null, folderId,
    path: parent ? `${parent.name} / ${field.name}` : field.name,
  }
}

// ── Files ────────────────────────────────────────────────────────────────────

/** The Drive client that can read a stored file; undefined stands for the central account. */
export async function driveOf(file: StoredFile): Promise<DriveClient | undefined> {
  if (file.storage !== "user") return undefined
  const connection = file.drive_user_id ? await loadConnection(file.drive_user_id) : null
  if (!connection) throw new ApiError(409, "Bu dosyanın bulunduğu Google Drive artık bağlı değil")
  return connection.client
}

export interface StoredAt extends Required<StoredFile> { drive_web_link: string }

export async function storePdf(articleId: string, name: string, content: Buffer, place: Place): Promise<StoredAt> {
  const { fileId, webViewLink } = await uploadFileToDrive(name, "application/pdf", content, place.folderId, place.client)
  return {
    drive_file_id: fileId, storage: place.storage, drive_user_id: place.drive_user_id,
    drive_web_link: place.storage === "field" ? webViewLink : pdfPath(articleId),
  }
}

/** Remove a stored PDF. In a member's own Drive it only goes to the trash. */
export async function removePdf(file: StoredFile): Promise<void> {
  const client = await driveOf(file)
  if (client) await trashDriveFile(file.drive_file_id, client)
  else await deleteFileFromDrive(file.drive_file_id)
}

/**
 * Move the PDF of an article to another place. Afterwards the caller stores
 * `at`, then calls `done` to drop the old copy, or `undo` if storing failed.
 */
export async function relocatePdf(articleId: string, file: StoredFile, place: Place): Promise<{
  at: StoredAt
  done: () => Promise<void>
  undo: () => Promise<void>
}> {
  const from = await driveOf(file)
  if (!from && !place.client) {
    const undo = await moveToDriveFolder(file.drive_file_id, place.folderId)
    const link = place.storage === "field" ? (await driveFileInfo(file.drive_file_id))?.webViewLink : pdfPath(articleId)
    return {
      at: {
        drive_file_id: file.drive_file_id, storage: place.storage, drive_user_id: null,
        drive_web_link: link ?? `https://drive.google.com/file/d/${file.drive_file_id}/view`,
      },
      done: async () => {},
      undo,
    }
  }
  const info = await driveFileInfo(file.drive_file_id, from)
  if (!info) throw new ApiError(409, "Makalenin PDF dosyası Drive'da bulunamadı")
  const at = await storePdf(articleId, info.name || "makale.pdf", await downloadDriveFile(file.drive_file_id, from), place)
  const drop = async (which: StoredFile) => {
    try {
      await removePdf(which)
    } catch (err) {
      console.error(`Removing a leftover copy failed (Drive ID: ${which.drive_file_id}):`, err instanceof Error ? err.message : err)
    }
  }
  return { at, done: () => drop(file), undo: () => drop(at) }
}

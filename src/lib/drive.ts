// Import only the Drive API: the "googleapis" root loads every Google API
// (~700 ms / ~90 MB extra on each cold start).
import { auth as googleAuth, drive as createDriveClient, type drive_v3 } from "googleapis/build/src/apis/drive/index.js"
import { Readable } from "stream"
import { ApiError } from "@/lib/api"
import { centralAccount } from "@/lib/central-account"

export type DriveClient = drive_v3.Drive

// ─── Client factories ─────────────────────────────────────────────────────────

let _serviceAccountClient: DriveClient | null = null

function buildServiceAccountClient(): DriveClient {
  if (_serviceAccountClient) return _serviceAccountClient

  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON!
  let decoded: string
  try {
    decoded = Buffer.from(raw, "base64").toString("utf-8")
    JSON.parse(decoded)
  } catch {
    decoded = raw
  }

  const key = JSON.parse(decoded) as { client_email: string; private_key: string }
  const auth = new googleAuth.JWT({
    email: key.client_email,
    key: key.private_key,
    scopes: ["https://www.googleapis.com/auth/drive"],
  })
  _serviceAccountClient = createDriveClient({ version: "v3", auth })
  return _serviceAccountClient
}

let _centralClient: { client: DriveClient; refreshToken: string } | null = null

function buildCentralCredentialClient(refreshToken: string): DriveClient {
  if (_centralClient?.refreshToken !== refreshToken) _centralClient = { client: buildUserClient(refreshToken), refreshToken }
  return _centralClient.client
}

/** The Drive of a member who connected their own; see lib/storage.ts. */
export function buildUserClient(refreshToken: string): DriveClient {
  const auth = new googleAuth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET)
  auth.setCredentials({ refresh_token: refreshToken })
  return createDriveClient({ version: "v3", auth })
}

/**
 * Returns a Drive client for WRITE operations.
 *
 * Uses ONLY:
 *   1. Service account (GOOGLE_SERVICE_ACCOUNT_JSON) — preferred
 *   2. Central refresh token (CENTRAL_DRIVE_REFRESH_TOKEN)
 *   3. The account an admin connected on the setup page
 *
 * No user-OAuth fallback. Every file/folder created this way is owned by the
 * central account, so any subsequent rename/delete/move will succeed regardless
 * of who triggered the action in the app.
 *
 * Permission guard (who CAN trigger an action) is enforced in the route handler
 * BEFORE calling Drive; this function is only the executor.
 */
async function getWriteClient(): Promise<DriveClient> {
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    try {
      return buildServiceAccountClient()
    } catch (err) {
      console.error("Service account client build failed, trying central credential:", err)
    }
  }
  const refreshToken = process.env.CENTRAL_DRIVE_REFRESH_TOKEN || (await centralAccount())?.refreshToken
  if (!refreshToken) throw new ApiError(503, NOT_CONNECTED)
  return buildCentralCredentialClient(refreshToken)
}

const NOT_CONNECTED = "Ortak Drive henüz bağlanmamış. Yönetici, menüdeki Kurulum durumu sayfasından bağlayabilir."

/** The folder that holds the shared library. */
export async function driveRoot(): Promise<string> {
  const folderId = process.env.DRIVE_ROOT_FOLDER_ID || (await centralAccount())?.folderId
  if (!folderId) throw new ApiError(503, NOT_CONNECTED)
  return folderId
}

// ─── Retry helper ─────────────────────────────────────────────────────────────

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504])

async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 600
): Promise<T> {
  let lastErr: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn()
    } catch (err) {
      lastErr = err
      if (!isRetryable(err) || attempt === maxAttempts) break
      const delay = baseDelayMs * 2 ** (attempt - 1) + Math.random() * 300
      await new Promise((r) => setTimeout(r, delay))
    }
  }
  throw lastErr
}

function isRetryable(err: unknown): boolean {
  const e = err as { status?: number; code?: number; errors?: Array<{ reason?: string }> }
  const status = e.status ?? e.code
  if (typeof status === "number" && RETRYABLE_STATUS.has(status)) return true
  if (e.errors?.[0]?.reason === "rateLimitExceeded") return true
  if (err instanceof Error) {
    const msg = err.message.toLowerCase()
    if (msg.includes("econnreset") || msg.includes("socket hang up") || msg.includes("etimedout")) {
      return true
    }
  }
  return false
}

// ─── Public write helpers ─────────────────────────────────────────────────────
// Everything in the shared library uses the central credential, whoever acts, so
// ownership stays with the central account. The optional last argument is only for
// private files kept in the Drive a member connected.

export async function createDriveFolder(
  name: string,
  parentId: string,
  client?: DriveClient
): Promise<string> {
  const drive = client ?? await getWriteClient()
  const res = await withRetry(() =>
    drive.files.create({
      requestBody: { name, mimeType: "application/vnd.google-apps.folder", parents: [parentId] },
      fields: "id",
    })
  )
  if (!res.data.id) throw new Error("Drive folder creation returned no ID")
  return res.data.id
}

export async function uploadFileToDrive(
  fileName: string,
  mimeType: string,
  buffer: Buffer,
  folderId: string,
  client?: DriveClient
): Promise<{ fileId: string; webViewLink: string }> {
  const drive = client ?? await getWriteClient()
  const res = await withRetry(() =>
    drive.files.create({
      requestBody: { name: fileName, parents: [folderId] },
      // A new stream per attempt: a retried one would already be consumed.
      media: { mimeType, body: Readable.from(buffer) },
      fields: "id,webViewLink",
    })
  )
  if (!res.data.id || !res.data.webViewLink) {
    throw new Error("Drive file upload returned incomplete data")
  }
  return { fileId: res.data.id, webViewLink: res.data.webViewLink }
}

export async function downloadDriveFile(fileId: string, client?: DriveClient): Promise<Buffer> {
  const drive = client ?? await getWriteClient()
  const res = await withRetry(() =>
    drive.files.get({ fileId, alt: "media" }, { responseType: "arraybuffer", timeout: 30_000 })
  )
  return Buffer.from(res.data as unknown as ArrayBuffer)
}

/** The content of a file as a stream, for passing it on without holding it in memory. */
export async function openDriveFile(
  fileId: string, client?: DriveClient
): Promise<{ stream: Readable; size: string | null }> {
  const drive = client ?? await getWriteClient()
  const res = await withRetry(() => drive.files.get({ fileId, alt: "media" }, { responseType: "stream" }))
  const headers = res.headers as unknown as Headers | Record<string, string>
  const size = headers instanceof Headers ? headers.get("content-length") : headers["content-length"]
  return { stream: res.data as unknown as Readable, size: size ?? null }
}

/** Name and state of a file, or null when it does not exist or is not accessible. */
export async function driveFileInfo(
  fileId: string, client?: DriveClient
): Promise<{ name: string; webViewLink: string | null; trashed: boolean } | null> {
  const drive = client ?? await getWriteClient()
  try {
    const { data } = await withRetry(() => drive.files.get({ fileId, fields: "name,webViewLink,trashed" }))
    return { name: data.name ?? "", webViewLink: data.webViewLink ?? null, trashed: data.trashed ?? false }
  } catch (err) {
    const { status, code } = err as { status?: number; code?: number }
    if ((status ?? code) === 404) return null
    throw err
  }
}

/** Move a file to the trash, where its owner can still get it back for 30 days. */
export async function trashDriveFile(fileId: string, drive: DriveClient): Promise<void> {
  if (!await driveFileInfo(fileId, drive)) return
  await withRetry(() => drive.files.update({ fileId, requestBody: { trashed: true } }))
}

/**
 * Delete a Drive file/folder.
 * Gracefully handles 404 (already deleted or not accessible by the central
 * account) — logs a warning but does NOT throw.
 */
export async function deleteFileFromDrive(fileId: string): Promise<void> {
  const drive = await getWriteClient()
  try {
    await withRetry(() => drive.files.delete({ fileId }))
  } catch (err) {
    const status = (err as { status?: number; code?: number }).status
      ?? (err as { status?: number; code?: number }).code
    if (status === 404) {
      console.warn(
        `Drive dosyası/klasörü bulunamadı veya merkezi hesap erişemiyor (ID: ${fileId}). ` +
        "İşlem atlandı — DB tutarlı."
      )
      return
    }
    throw err
  }
}

/** Move a Drive file/folder to a new parent folder. Verifies the move succeeded. */
export async function moveDriveFile(
  fileId: string,
  toParentId: string,
  fromParentId: string
): Promise<void> {
  const drive = await getWriteClient()
  const res = await withRetry(() =>
    drive.files.update({
      fileId,
      addParents: toParentId,
      removeParents: fromParentId,
      fields: "id,parents",
    })
  )
  const parents = (res.data.parents ?? []) as string[]
  if (!parents.includes(toParentId)) {
    throw new Error(
      `Drive dosyası taşınamadı (ID: ${fileId}). Mevcut parents: ${parents.join(",")}`
    )
  }
}

/**
 * Move a file/folder into `toParentId`, whatever its current parents are.
 * Returns a function that puts it back (best-effort).
 */
export async function moveToDriveFolder(
  fileId: string,
  toParentId: string
): Promise<() => Promise<void>> {
  const drive = await getWriteClient()
  const current = await withRetry(() => drive.files.get({ fileId, fields: "parents" }))
  const from = (current.data.parents ?? []).filter((p) => p !== toParentId)
  if (from.length === 0 && current.data.parents?.includes(toParentId)) return async () => {}
  await moveDriveFile(fileId, toParentId, from.join(","))
  return async () => {
    if (from.length === 0) return
    try {
      await moveDriveFile(fileId, from[0], toParentId)
    } catch (err) {
      console.error(`Drive rollback failed (ID: ${fileId}):`, err)
    }
  }
}

/**
 * Copy a Drive file into a destination folder using the central credential.
 * The copy is owned by the central account. The original is NOT deleted.
 */
export async function copyDriveFile(
  fileId: string,
  destinationParentId: string
): Promise<{ fileId: string; webViewLink: string }> {
  const drive = await getWriteClient()
  const res = await withRetry(() =>
    drive.files.copy({
      fileId,
      requestBody: { parents: [destinationParentId] },
      fields: "id,webViewLink",
    })
  )
  if (!res.data.id || !res.data.webViewLink) {
    throw new Error("Drive file copy returned incomplete data")
  }
  return { fileId: res.data.id, webViewLink: res.data.webViewLink }
}

export async function renameDriveFile(
  fileId: string,
  newName: string
): Promise<void> {
  const drive = await getWriteClient()
  await withRetry(() =>
    drive.files.update({ fileId, requestBody: { name: newName } })
  )
}

export async function listDriveFolders(
  parentId: string
): Promise<Array<{ id: string; name: string }>> {
  const drive = await getWriteClient()
  const res = await withRetry(() =>
    drive.files.list({
      q: `'${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      fields: "files(id,name)",
      orderBy: "name",
      pageSize: 1000,
    })
  )
  return (res.data.files ?? []) as Array<{ id: string; name: string }>
}

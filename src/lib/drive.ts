// Import only the Drive API: the "googleapis" root loads every Google API
// (~700 ms / ~90 MB extra on each cold start).
import { auth as googleAuth, drive as createDriveClient, type drive_v3 } from "googleapis/build/src/apis/drive/index.js"
import { Readable } from "stream"

type DriveClient = drive_v3.Drive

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

let _centralClient: DriveClient | null = null

function buildCentralCredentialClient(): DriveClient {
  if (_centralClient) return _centralClient

  if (!process.env.CENTRAL_DRIVE_REFRESH_TOKEN) {
    throw new Error("CENTRAL_DRIVE_REFRESH_TOKEN ortam değişkeni ayarlanmamış.")
  }
  const auth = new googleAuth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  )
  auth.setCredentials({ refresh_token: process.env.CENTRAL_DRIVE_REFRESH_TOKEN })
  _centralClient = createDriveClient({ version: "v3", auth })
  return _centralClient
}

/**
 * Returns a Drive client for WRITE operations.
 *
 * Uses ONLY:
 *   1. Service account (GOOGLE_SERVICE_ACCOUNT_JSON) — preferred
 *   2. Central refresh token (CENTRAL_DRIVE_REFRESH_TOKEN)
 *
 * No user-OAuth fallback. Every file/folder created this way is owned by the
 * central account, so any subsequent rename/delete/move will succeed regardless
 * of who triggered the action in the app.
 *
 * Permission guard (who CAN trigger an action) is enforced in the route handler
 * BEFORE calling Drive; this function is only the executor.
 */
function getWriteClient(): DriveClient {
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    try {
      return buildServiceAccountClient()
    } catch (err) {
      console.error("Service account client build failed, trying central credential:", err)
    }
  }

  if (process.env.CENTRAL_DRIVE_REFRESH_TOKEN) {
    return buildCentralCredentialClient()
  }

  throw new Error(
    "Drive yazma işlemleri için merkezi kimlik yapılandırılmamış. " +
    "CENTRAL_DRIVE_REFRESH_TOKEN veya GOOGLE_SERVICE_ACCOUNT_JSON ayarlayın."
  )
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
// All write operations use the central credential only.
// No accessToken / user-OAuth fallback — ownership stays with the central account.

export async function createDriveFolder(
  name: string,
  parentId: string
): Promise<string> {
  const drive = getWriteClient()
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
  folderId: string
): Promise<{ fileId: string; webViewLink: string }> {
  const drive = getWriteClient()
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

/** The content of a file, read with the central account. */
export async function downloadDriveFile(fileId: string): Promise<Buffer> {
  const drive = getWriteClient()
  const res = await withRetry(() =>
    drive.files.get({ fileId, alt: "media" }, { responseType: "arraybuffer", timeout: 30_000 })
  )
  return Buffer.from(res.data as unknown as ArrayBuffer)
}

/**
 * Delete a Drive file/folder.
 * Gracefully handles 404 (already deleted or not accessible by the central
 * account) — logs a warning but does NOT throw.
 */
export async function deleteFileFromDrive(fileId: string): Promise<void> {
  const drive = getWriteClient()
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
  const drive = getWriteClient()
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
  const drive = getWriteClient()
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
  const drive = getWriteClient()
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
  const drive = getWriteClient()
  await withRetry(() =>
    drive.files.update({ fileId, requestBody: { name: newName } })
  )
}

export async function listDriveFolders(
  parentId: string
): Promise<Array<{ id: string; name: string }>> {
  const drive = getWriteClient()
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

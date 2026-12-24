import { decryptKey, encryptKey } from "@/lib/secret-box"
import { supabase } from "@/lib/supabase"

/**
 * The Google account that owns the shared library. It comes from the environment,
 * or an admin connects it on the setup page, which stores it encrypted.
 * No Drive client in here: auth.ts, and so the proxy, uses this file too.
 */
export interface CentralAccount { refreshToken: string; folderId: string }

interface Stored { user_id: string; folder_id: string; encrypted_token: string }

const KEY = "central_drive"
const CACHE_MS = 60_000

let cache: { account: CentralAccount | null; at: number } | null = null

export const centralAccountInEnv = () => !!(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.CENTRAL_DRIVE_REFRESH_TOKEN)

export async function storedCentral(): Promise<Stored | null> {
  const { data, error } = await supabase.from("app_settings").select("value").eq("key", KEY).maybeSingle()
  if (error && error.code !== "PGRST205") throw new Error(`Reading the shared Drive account failed: ${error.message}`)
  return data ? JSON.parse(data.value) as Stored : null
}

export async function centralAccount(): Promise<CentralAccount | null> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.account
  const stored = await storedCentral()
  const account = stored && {
    refreshToken: decryptKey(stored.encrypted_token, stored.user_id, "central-drive"), folderId: stored.folder_id,
  }
  // "Not connected yet" is not remembered, so connecting takes effect at once.
  cache = account && { account, at: Date.now() }
  return account
}

export async function storeCentral(userId: string, refreshToken: string, folderId: string): Promise<void> {
  const value: Stored = { user_id: userId, folder_id: folderId, encrypted_token: encryptKey(refreshToken, userId, "central-drive") }
  const { error } = await supabase.from("app_settings").upsert({ key: KEY, value: JSON.stringify(value) })
  if (error) throw new Error(`Storing the shared Drive account failed: ${error.message}`)
  cache = null
}

/** Google keeps a limited number of tokens per account, so take over the one of each new sign-in. Best effort. */
export async function renewCentralToken(userId: string, refreshToken: string): Promise<void> {
  if (centralAccountInEnv()) return
  try {
    const stored = await storedCentral()
    if (stored?.user_id === userId) await storeCentral(userId, refreshToken, stored.folder_id)
  } catch (err) {
    console.error("Renewing the shared Drive token failed:", err instanceof Error ? err.message : err)
  }
}

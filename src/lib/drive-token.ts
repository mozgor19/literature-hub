import { renewCentralToken } from "@/lib/central-account"
import { encryptKey } from "@/lib/secret-box"
import { supabase } from "@/lib/supabase"

/**
 * Google issues a new token at each sign-in; keep that of a connected Drive current.
 * Best effort: must not block the sign-in. Its own file, because auth.ts also runs in
 * the proxy, where the Drive client of lib/storage.ts has no place.
 */
export async function renewDriveToken(userId: string, refreshToken: string): Promise<void> {
  await renewCentralToken(userId, refreshToken)
  const { error } = await supabase.from("drive_connections")
    .update({ encrypted_token: encryptKey(refreshToken, userId, "drive-tokens") }).eq("user_id", userId)
  if (error && error.code !== "PGRST205") console.error("Renewing the Drive token failed:", error.message)
}

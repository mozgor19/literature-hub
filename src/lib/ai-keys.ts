import { supabase } from "@/lib/supabase"
import { must } from "@/lib/api"
import { decryptKey, encryptKey } from "@/lib/secret-box"
import { isProviderId, PROVIDERS, type AiKeyStatus, type ProviderId } from "@/lib/ai-providers"

/** A user's keys, one per provider; `active` is the one in use. Stored as one encrypted text. */
export interface AiKeys {
  active: ProviderId
  keys: Partial<Record<ProviderId, { key: string; model?: string }>>
}

// ── Storage ──────────────────────────────────────────────────────────────────

/** Rows from before other providers existed hold a bare Claude key. */
export function parseKeys(plain: string): AiKeys {
  if (!plain.startsWith("{")) return { active: "claude", keys: { claude: { key: plain } } }
  return JSON.parse(plain) as AiKeys
}

const hint = (key: string) => `…${key.slice(-4)}`

/** Null without a stored key; "unreadable" when the encryption secret has changed since. */
export async function loadKeys(userId: string): Promise<AiKeys | null | "unreadable"> {
  const { data, error } = await supabase
    .from("user_ai_keys").select("encrypted_key").eq("user_id", userId).maybeSingle()
  if (error) must({ data: null, error })
  if (!data) return null
  try {
    return parseKeys(decryptKey(data.encrypted_key, userId))
  } catch {
    return "unreadable"
  }
}

export async function saveKeys(userId: string, keys: AiKeys): Promise<void> {
  must(await supabase
    .from("user_ai_keys")
    .upsert({
      user_id: userId, encrypted_key: encryptKey(JSON.stringify(keys), userId),
      key_hint: hint(keys.keys[keys.active]?.key ?? ""), updated_at: new Date().toISOString(),
    })
    .select("user_id"))
}

export async function deleteKeys(userId: string): Promise<void> {
  must(await supabase.from("user_ai_keys").delete().eq("user_id", userId).select("user_id"))
}

/** What the browser may know about the keys. */
export function keyStatus(stored: AiKeys | null): AiKeyStatus {
  const status: AiKeyStatus = { active: stored?.active ?? null, keys: {} }
  for (const [id, entry] of Object.entries(stored?.keys ?? {})) {
    if (isProviderId(id)) status.keys[id] = { hint: hint(entry.key), model: entry.model ?? PROVIDERS[id].defaultModel }
  }
  return status
}

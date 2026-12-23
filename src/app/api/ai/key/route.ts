import { NextResponse } from "next/server"
import { ApiError, jsonBody, route, text } from "@/lib/api"
import { aiClient } from "@/lib/ai"
import { deleteKeys, keyStatus, loadKeys, saveKeys } from "@/lib/ai-keys"
import { isProviderId, PROVIDERS, type ProviderId } from "@/lib/ai-providers"

/** The stored keys, or null when there are none that can be read. */
async function readableKeys(userId: string) {
  const stored = await loadKeys(userId)
  return stored === "unreadable" ? null : stored
}

function providerOf(value: unknown): ProviderId {
  if (!isProviderId(value)) throw new ApiError(400, "Bilinmeyen yapay zekâ sağlayıcısı")
  return value
}

/** Keys that show whose they are; catches a key pasted under the wrong name before it is sent there. */
const PREFIXES: Array<[string, ProviderId]> = [
  ["sk-ant-", "claude"], ["sk-or-", "openrouter"], ["sk-proj-", "openai"], ["AIza", "gemini"], ["AQ.", "gemini"],
]

// A key itself never leaves the server again: only its last characters.
export const GET = route(async ({ userId }) => NextResponse.json(keyStatus(await readableKeys(userId))))

// PUT { provider, api_key } — check the key, store it and start using it.
export const PUT = route(async ({ request, userId }) => {
  const body = await jsonBody(request)
  const provider = providerOf(body.provider)
  const key = text(body.api_key, 1000)
  if (!key || !/^[\x21-\x7e]{16,}$/.test(key)) throw new ApiError(400, "Geçerli bir API anahtarı girin")
  const owner = PREFIXES.find(([prefix]) => key.startsWith(prefix))?.[1]
  if (owner && owner !== provider) {
    throw new ApiError(400, `Bu bir ${PROVIDERS[owner].label} anahtarı gibi görünüyor. Yukarıdan ${PROVIDERS[owner].label} seçin`)
  }

  const models = await aiClient(provider, key).models()
  const stored = await readableKeys(userId)
  const { defaultModel } = PROVIDERS[provider]
  const wanted = stored?.keys[provider]?.model ?? defaultModel
  // Keep the default even if it isn't listed (e.g. an alias).
  const model = wanted === defaultModel || models.includes(wanted) ? wanted : defaultModel
  const next = { active: provider, keys: { ...stored?.keys, [provider]: { key, model } } }
  await saveKeys(userId, next)
  return NextResponse.json(keyStatus(next))
})

// PATCH { provider, model? } — use this provider, optionally with another model.
export const PATCH = route(async ({ request, userId }) => {
  const body = await jsonBody(request)
  const provider = providerOf(body.provider)
  const stored = await readableKeys(userId)
  const entry = stored?.keys[provider]
  if (!stored || !entry) throw new ApiError(404, "Bu sağlayıcı için kayıtlı anahtar yok")
  let { model } = entry
  if ("model" in body) {
    model = text(body.model, 200) ?? undefined
    if (!model || !/^[\w.:/~@-]+$/.test(model)) throw new ApiError(400, "Geçersiz model")
  }
  const next = { active: provider, keys: { ...stored.keys, [provider]: { ...entry, model } } }
  await saveKeys(userId, next)
  return NextResponse.json(keyStatus(next))
})

// DELETE ?provider= — forget one key; another stored one takes over.
export const DELETE = route(async ({ request, userId }) => {
  const provider = providerOf(new URL(request.url).searchParams.get("provider"))
  const stored = await readableKeys(userId)
  const keys = { ...stored?.keys }
  delete keys[provider]
  const remaining = Object.keys(keys).filter(isProviderId)
  if (!stored || remaining.length === 0) {
    await deleteKeys(userId)
    return NextResponse.json(keyStatus(null))
  }
  const next = { active: stored.active === provider ? remaining[0] : stored.active, keys }
  await saveKeys(userId, next)
  return NextResponse.json(keyStatus(next))
})

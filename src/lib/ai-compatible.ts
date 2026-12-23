import { ApiError } from "@/lib/api"
import { PROVIDERS, type ProviderId } from "@/lib/ai-providers"
import type { AiClient, AskOptions } from "@/lib/ai"

/** Every provider except Claude: they all offer OpenAI's Chat Completions format. */
type CompatibleId = Exclude<ProviderId, "claude">

const BASE: Record<CompatibleId, string> = {
  gemini: "https://generativelanguage.googleapis.com/v1beta/openai",
  openai: "https://api.openai.com/v1",
  deepseek: "https://api.deepseek.com",
  openrouter: "https://openrouter.ai/api/v1",
}

const TIMEOUT = 55_000
/** Listed by the providers, but not made for a text conversation. */
const NOT_CHAT = /embed|tts|audio|speech|transcri|whisper|image|dall-e|sora|veo|imagen|lyria|banana|omni|live|realtime|moderation|robotics|computer-use|search|codex|instruct|babbage|davinci|aqa|genie|decision|translate|cyber/i

interface ErrorBody { error?: { message?: string; code?: string | number; status?: string } }

/** Turn an error response into a message the user can act on. The provider's text may quote the key: don't repeat it for key errors. */
export function providerError(id: CompatibleId, status: number, raw: string): ApiError {
  const { label } = PROVIDERS[id]
  let error: ErrorBody["error"]
  try {
    const body = JSON.parse(raw) as ErrorBody | ErrorBody[] // Gemini wraps stream errors in a list
    error = (Array.isArray(body) ? body[0] : body)?.error
  } catch { /* not JSON */ }
  const message = error?.message ?? ""

  if (status === 401 || (status === 400 && /api key/i.test(message))) {
    return new ApiError(422, `${label} API anahtarı geçersiz. Yeni oluşturduysanız bir dakika sonra tekrar deneyin`)
  }
  if (status === 402 || error?.code === "insufficient_quota") return new ApiError(422, `${label} hesabınızın bakiyesi yetersiz`)
  if (status === 403) return new ApiError(422, `${label} anahtarınızın bu işlem için yetkisi yok`)
  if (status === 404) return new ApiError(422, `Seçili ${label} modeli kullanılamıyor. Profilim sayfasından başka bir model seçin`)
  if (status === 429) {
    return new ApiError(429, `${label} kullanım sınırına ulaşıldı. Biraz sonra tekrar deneyin veya Profilim sayfasından başka bir model seçin`)
  }
  console.error(`${label} API error:`, status, message.slice(0, 500))
  return new ApiError(502, status === 400
    ? `${label} isteği reddetti: ${message.slice(0, 300)}`
    : `${label} şu anda yanıt veremiyor`)
}

async function request(id: CompatibleId, key: string, path: string, init: RequestInit = {}): Promise<Response> {
  let res: Response
  try {
    res = await fetch(BASE[id] + path, {
      ...init,
      cache: "no-store",
      redirect: "error", // never carry the key to another address
      headers: { Authorization: `Bearer ${key}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    })
  } catch (err) {
    if (init.signal?.aborted) throw err // too slow, or the reader has left
    console.error(`${PROVIDERS[id].label} request failed:`, err instanceof Error ? err.message : err)
    throw new ApiError(502, `${PROVIDERS[id].label} servisine ulaşılamadı`)
  }
  if (!res.ok) throw providerError(id, res.status, await res.text().catch(() => ""))
  return res
}

/** The `data:` payloads of a server-sent event stream. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  try {
    for (;;) {
      const { value, done } = await reader.read()
      buffer += done ? decoder.decode() + "\n" : decoder.decode(value, { stream: true })
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines) {
        if (line.startsWith("data:")) yield line.slice(5).trim()
      }
      if (done) return
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}

/** Shorter thinking for quick tasks. Only for the default models: others may reject the setting. */
function effortSettings(id: CompatibleId, model: string, effort: NonNullable<AskOptions["effort"]>) {
  if (model !== PROVIDERS[id].defaultModel) return {}
  if (id === "deepseek") return effort === "low" ? { thinking: { type: "disabled" } } : { reasoning_effort: "low" }
  return id === "openrouter" ? {} : { reasoning_effort: effort }
}

interface StreamChunk extends ErrorBody {
  choices?: Array<{ delta?: { content?: string | null }; finish_reason?: string | null }>
}

export function compatibleClient(id: CompatibleId, key: string, model: string): AiClient {
  return {
    label: PROVIDERS[id].label,

    async *stream({ system, messages, effort = "medium" }, signal) {
      const res = await request(id, key, "/chat/completions", {
        method: "POST",
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]),
        body: JSON.stringify({
          model, stream: true, messages: [{ role: "system", content: system }, ...messages],
          ...effortSettings(id, model, effort),
        }),
      })
      if (!res.body) throw new ApiError(502, `${PROVIDERS[id].label} boş yanıt verdi`)
      for await (const data of sseData(res.body)) {
        if (data === "[DONE]") return
        const chunk = JSON.parse(data) as StreamChunk
        if (chunk.error) throw providerError(id, Number(chunk.error.code) || 502, data)
        const choice = chunk.choices?.[0]
        if (choice?.delta?.content) yield { text: choice.delta.content }
        if (choice?.finish_reason === "length") yield { stop: "length" }
        if (choice?.finish_reason === "content_filter") yield { stop: "refused" }
      }
    },

    async models() {
      const signal = AbortSignal.timeout(15_000)
      // OpenRouter's model list is public, so it says nothing about the key.
      if (id === "openrouter") await request(id, key, "/key", { signal })
      const { data } = await (await request(id, key, "/models", { signal })).json() as { data?: Array<{ id: string }> }
      return (data ?? []).map((m) => m.id.replace(/^models\//, "")).filter((name) => !NOT_CHAT.test(name)).sort()
    },
  }
}

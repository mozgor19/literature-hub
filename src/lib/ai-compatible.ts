import { ApiError } from "@/lib/api"
import { PROVIDERS, type ProviderId } from "@/lib/ai-providers"
import type { AiClient, AskOptions } from "@/lib/ai"

/** Every provider except Claude: they all offer OpenAI's Chat Completions format. */
type CompatibleId = Exclude<ProviderId, "claude">

const GEMINI = "https://generativelanguage.googleapis.com/v1beta"
const BASE: Record<CompatibleId, string> = {
  gemini: `${GEMINI}/openai`,
  openai: "https://api.openai.com/v1",
  deepseek: "https://api.deepseek.com",
  openrouter: "https://openrouter.ai/api/v1",
}

const TIMEOUT = 55_000
/** Listed by the providers, but not made for a text conversation. */
const NOT_CHAT = /embed|tts|audio|speech|transcri|whisper|image|dall-e|sora|veo|imagen|lyria|banana|omni|live|realtime|moderation|robotics|computer-use|search|codex|instruct|babbage|davinci|aqa|genie|decision|translate|cyber/i

/** The provider is overloaded or failing on its side; the same request may work a moment later. */
class BusyError extends ApiError {}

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
  if (status === 408 || status >= 500) {
    return new BusyError(502, `${label} şu anda çok yoğun (hata ${status}). Birkaç dakika sonra tekrar deneyin veya başka bir yapay zekâ seçin`)
  }
  return new ApiError(502, status === 400
    ? `${label} isteği reddetti: ${message.slice(0, 300)}`
    : `${label} isteği yanıtlayamadı (hata ${status})`)
}

async function request(id: CompatibleId, key: string, path: string, init: RequestInit = {}): Promise<Response> {
  return send(id, BASE[id] + path, { Authorization: `Bearer ${key}` }, init)
}

async function send(id: CompatibleId, url: string, auth: Record<string, string>, init: RequestInit): Promise<Response> {
  let res: Response
  try {
    res = await fetch(url, {
      ...init,
      cache: "no-store",
      redirect: "error", // never carry the key to another address
      headers: { ...auth, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    })
  } catch (err) {
    if (init.signal?.aborted) throw err // too slow, or the reader has left
    console.error(`${PROVIDERS[id].label} request failed:`, err instanceof Error ? err.message : err)
    throw new BusyError(502, `${PROVIDERS[id].label} servisine ulaşılamadı`)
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

interface GeminiChunk extends ErrorBody {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> }; finishReason?: string }>
  promptFeedback?: { blockReason?: string }
}

/** Gemini's own format: its OpenAI-compatible one doesn't take PDF files. */
async function* geminiWithPdf(
  key: string, model: string, { system, messages, pdf }: AskOptions, signal: AbortSignal
): ReturnType<AiClient["stream"]> {
  const file = { inlineData: { mimeType: "application/pdf", data: pdf!.toString("base64") } }
  const res = await send("gemini", `${GEMINI}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
    { "x-goog-api-key": key }, {
      method: "POST", signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: messages.map(({ role, content }, i) => ({
          role: role === "assistant" ? "model" : "user",
          parts: i === 0 ? [file, { text: content }] : [{ text: content }],
        })),
      }),
    })
  if (!res.body) throw new ApiError(502, "Gemini boş yanıt verdi")
  for await (const data of sseData(res.body)) {
    const chunk = JSON.parse(data) as GeminiChunk
    if (chunk.error) throw providerError("gemini", Number(chunk.error.code) || 502, data)
    const candidate = chunk.candidates?.[0]
    for (const part of candidate?.content?.parts ?? []) {
      if (part.text && !part.thought) yield { text: part.text }
    }
    if (candidate?.finishReason === "MAX_TOKENS") yield { stop: "length" }
    if (chunk.promptFeedback?.blockReason || candidate?.finishReason === "SAFETY") yield { stop: "refused" }
  }
}

interface StreamChunk extends ErrorBody {
  choices?: Array<{ delta?: { content?: string | null }; finish_reason?: string | null }>
}

/** Waits before the second and third attempt; as the providers advise, longer each time. */
const RETRY_AFTER = [1000, 3000]
/** Has its own capacity, so it often still answers when the newest model is overloaded. */
const FALLBACK_MODEL: Partial<Record<CompatibleId, string>> = { gemini: "gemini-3.8-flash" }

export function compatibleClient(id: CompatibleId, key: string, chosenModel: string): AiClient {
  const fallback = FALLBACK_MODEL[id]
  const attempts = [
    { model: chosenModel, plain: false, wait: 0 },
    { model: chosenModel, plain: false, wait: RETRY_AFTER[0] },
    // Without optional settings, in case one of them is what fails.
    { model: chosenModel, plain: true, wait: RETRY_AFTER[1] },
    ...(fallback && fallback !== chosenModel ? [{ model: fallback, plain: true, wait: 0 }] : []),
  ]
  return {
    label: PROVIDERS[id].label,
    readsPdf: id === "gemini" || id === "openai",

    async *stream(options, readerSignal) {
      const signal = AbortSignal.any([readerSignal, AbortSignal.timeout(options.timeoutMs ?? TIMEOUT)])
      let busy: unknown
      for (const { model, plain, wait } of attempts) {
        if (wait) await new Promise((resolve) => setTimeout(resolve, wait + Math.random() * 500))
        let started = false
        try {
          for await (const chunk of ask(model, plain, options, signal)) {
            // Say so when another model than the chosen one answers.
            if (!started && model !== chosenModel) this.label = `${PROVIDERS[id].label} (${model})`
            started = true
            yield chunk
          }
          return
        } catch (err) {
          // Text that was already shown can't be taken back; other errors would only repeat.
          if (started) throw err
          if (busy && !(err instanceof BusyError)) throw signal.aborted ? err : busy
          if (!(err instanceof BusyError)) throw err
          busy = err
        }
      }
      throw busy
    },

    async models() {
      const signal = AbortSignal.timeout(15_000)
      // OpenRouter's model list is public, so it says nothing about the key.
      if (id === "openrouter") await request(id, key, "/key", { signal })
      const { data } = await (await request(id, key, "/models", { signal })).json() as { data?: Array<{ id: string }> }
      return (data ?? []).map((m) => m.id.replace(/^models\//, "")).filter((name) => !NOT_CHAT.test(name)).sort()
    },
  }

  /** One attempt. */
  async function* ask(model: string, plain: boolean, options: AskOptions, signal: AbortSignal): ReturnType<AiClient["stream"]> {
    const { system, messages, effort = "medium", pdf } = options
    if (pdf && id === "gemini") {
      yield* geminiWithPdf(key, model, options, signal)
      return
    }
    const chat = messages.map((message, i) => i > 0 || !pdf ? message : {
      role: message.role,
      content: [
        { type: "file", file: { filename: "makale.pdf", file_data: `data:application/pdf;base64,${pdf.toString("base64")}` } },
        { type: "text", text: message.content },
      ],
    })
    const res = await request(id, key, "/chat/completions", {
      method: "POST",
      signal,
      body: JSON.stringify({
        model, stream: true, messages: [{ role: "system", content: system }, ...chat],
        ...(!plain && effortSettings(id, model, effort)),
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
  }
}

import { after } from "next/server"
import Anthropic from "@anthropic-ai/sdk"
import { ApiError } from "@/lib/api"
import { compatibleClient } from "@/lib/ai-compatible"
import { loadKeys } from "@/lib/ai-keys"
import { PROVIDERS, type ProviderId } from "@/lib/ai-providers"

export interface AiMessage { role: "user" | "assistant"; content: string }

export interface AskOptions {
  system: string
  messages: AiMessage[]
  effort?: "low" | "medium"
  /** Sent along with the first message; only for clients with `readsPdf`. */
  pdf?: Buffer
  timeoutMs?: number
}

export const DEFAULT_TIMEOUT = 55_000

/** A piece of the answer, or the reason it ended early. */
type Chunk = { text: string; stop?: never } | { stop: "refused" | "length"; text?: never }

/** One provider with one user's key. Failures are thrown as ApiError where possible. */
export interface AiClient {
  /** Who answers; changes when a substitute model had to step in. */
  label: string
  readsPdf: boolean
  stream(options: AskOptions, signal: AbortSignal): AsyncGenerator<Chunk>
  /** Names of the usable models. A free request, so it also checks the key. */
  models(): Promise<string[]>
}

// ── Claude ───────────────────────────────────────────────────────────────────

const CLAUDE_MODELS = ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"]

/** Translate SDK errors into messages the user can act on. */
function claudeError(err: unknown): unknown {
  if (err instanceof Anthropic.AuthenticationError) return new ApiError(422, "Claude API anahtarı geçersiz")
  if (err instanceof Anthropic.PermissionDeniedError) return new ApiError(422, "API anahtarının bu işlem için yetkisi yok")
  if (err instanceof Anthropic.RateLimitError) return new ApiError(429, "Claude kullanım sınırına ulaşıldı, biraz sonra tekrar deneyin")
  if (err instanceof Anthropic.APIConnectionError) return new ApiError(502, "Claude API'ye ulaşılamadı")
  if (err instanceof Anthropic.APIError) {
    console.error("Claude API error:", err.status, err.message)
    return new ApiError(502, err.status === 400
      ? `Claude isteği reddetti: ${err.message.slice(0, 300)}`
      : "Claude API şu anda yanıt veremiyor")
  }
  return err
}

function claudeClient(apiKey: string, model: string): AiClient {
  // With an explicit key the SDK never reads credentials from the server's environment.
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: DEFAULT_TIMEOUT })
  return {
    label: PROVIDERS.claude.label,
    readsPdf: true,

    async *stream({ system, messages, effort = "medium", pdf, timeoutMs = DEFAULT_TIMEOUT }, signal) {
      try {
        const stream = client.beta.messages.stream({
          model,
          max_tokens: 16_000,
          output_config: { effort },
          // Cached for a few minutes: follow-up questions about a long paper cost a tenth.
          system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
          messages: messages.map((message, i) => i > 0 || !pdf ? message : {
            role: message.role,
            content: [
              {
                type: "document" as const, cache_control: { type: "ephemeral" as const },
                source: { type: "base64" as const, media_type: "application/pdf" as const, data: pdf.toString("base64") },
              },
              { type: "text" as const, text: message.content },
            ],
          }),
          // If the model's safety classifier declines, the API retries on another model (not offered for Haiku).
          ...(!model.includes("haiku") && { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }),
        }, { signal, timeout: timeoutMs })
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") yield { text: event.delta.text }
          if (event.type === "message_delta" && event.delta.stop_reason === "refusal") yield { stop: "refused" }
          if (event.type === "message_delta" && event.delta.stop_reason === "max_tokens") yield { stop: "length" }
        }
      } catch (err) {
        throw claudeError(err)
      }
    },

    async models() {
      try {
        await client.models.list({ limit: 1 })
      } catch (err) {
        throw claudeError(err)
      }
      return CLAUDE_MODELS
    },
  }
}

// ── For the routes ───────────────────────────────────────────────────────────

export function aiClient(provider: ProviderId, apiKey: string, model = PROVIDERS[provider].defaultModel): AiClient {
  return provider === "claude" ? claudeClient(apiKey, model) : compatibleClient(provider, apiKey, model)
}

/** The provider the user has chosen, with their own key. */
export async function userAiClient(userId: string): Promise<AiClient> {
  const stored = await loadKeys(userId)
  if (stored === "unreadable") {
    throw new ApiError(428, "Kayıtlı API anahtarı okunamadı. Lütfen Profilim sayfasından yeniden ekleyin")
  }
  const entry = stored?.keys[stored.active]
  if (!stored || !entry) {
    throw new ApiError(428, "Önce Profilim sayfasından bir yapay zekâ anahtarı ekleyin (Gemini ücretsiz denenebilir)")
  }
  return aiClient(stored.active, entry.key, entry.model)
}

const refused = (client: AiClient) => `${client.label} bu isteği yanıtlamayı reddetti.`

function asApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err
  console.error("AI request failed:", err)
  return err instanceof DOMException && err.name === "TimeoutError"
    ? new ApiError(504, "Yanıt çok uzun sürdü. Tekrar deneyin veya Profilim sayfasından daha hızlı bir model seçin")
    : new ApiError(500, "Yapay zekâ isteği başarısız oldu")
}

/** Ask and wait for the whole answer. */
export async function askText(client: AiClient, options: AskOptions): Promise<string> {
  let answer = ""
  try {
    for await (const { text, stop } of client.stream(options, new AbortController().signal)) {
      if (stop === "refused") throw new ApiError(422, refused(client))
      answer += text ?? ""
    }
  } catch (err) {
    throw asApiError(err)
  }
  if (!answer.trim()) throw new ApiError(502, `${client.label} boş yanıt verdi, tekrar deneyin`)
  return answer.trim()
}

/**
 * Answer as a plain-text stream. Errors before the first word (bad key, rate
 * limit) reject, so the route can answer with a proper status code.
 * `onDone` receives the full text before the stream closes, or what there is of it
 * when the provider broke off (`complete` is false). A reader who leaves doesn't stop
 * the answer: it has to be paid for either way, so it is finished and stored.
 */
export async function streamText(
  client: AiClient,
  options: AskOptions,
  onDone?: (text: string, complete: boolean) => Promise<void>
): Promise<Response> {
  const chunks = client.stream(options, new AbortController().signal)
  let full = ""
  let reading = true

  const nextText = async (): Promise<string | null> => {
    const { value, done } = await chunks.next()
    if (done) return null
    if (value.stop === "refused") return `${full ? "\n\n" : ""}${refused(client)}`
    if (value.stop === "length") return "\n\n*(Yanıt uzunluk sınırında kesildi.)*"
    return value.text ?? ""
  }

  let first: string | null
  try {
    first = await nextText()
  } catch (err) {
    throw asApiError(err)
  }

  const encoder = new TextEncoder()
  let finished: Promise<void> | undefined
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      finished = (async () => {
        try {
          for (let chunk = first; chunk !== null; chunk = await nextText()) {
            full += chunk
            if (reading) controller.enqueue(encoder.encode(chunk))
          }
        } catch (err) {
          console.error("AI stream interrupted:", err)
          await onDone?.(full, false)
          if (reading) controller.error(err)
          return
        }
        await onDone?.(full, true)
        if (reading) controller.close()
      })().catch((err) => console.error("AI answer could not be delivered:", err))
    },
    cancel() {
      reading = false
    },
  })
  after(() => finished) // keeps the function running after the reader has left
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-AI-Provider": client.label },
  })
}

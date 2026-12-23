import Anthropic from "@anthropic-ai/sdk"
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto"
import { supabase } from "@/lib/supabase"
import { ApiError, must } from "@/lib/api"

const MODEL = "claude-opus-5-6"

// ── Stored keys: AES-256-GCM, bound to the owner ─────────────────────────────

function encryptionKey(): Buffer {
  const secret = process.env.AI_KEY_ENCRYPTION_SECRET || process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET
  if (!secret) throw new Error("AI_KEY_ENCRYPTION_SECRET or NEXTAUTH_SECRET is required")
  return Buffer.from(hkdfSync("sha256", secret, "literature-hub", "user-ai-keys", 32))
}

export function encryptKey(apiKey: string, userId: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv)
  cipher.setAAD(Buffer.from(userId))
  const data = Buffer.concat([cipher.update(apiKey, "utf8"), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64")
}

export function decryptKey(stored: string, userId: string): string {
  const raw = Buffer.from(stored, "base64")
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), raw.subarray(0, 12))
  decipher.setAAD(Buffer.from(userId))
  decipher.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")
}

// ── Client ───────────────────────────────────────────────────────────────────

export function aiClient(apiKey: string): Anthropic {
  // With an explicit key the SDK never reads credentials from the server's environment.
  return new Anthropic({ apiKey, maxRetries: 1, timeout: 55_000 })
}

export async function userAiClient(userId: string): Promise<Anthropic> {
  const { data, error } = await supabase
    .from("user_ai_keys").select("encrypted_key").eq("user_id", userId).maybeSingle()
  if (error) must({ data: null, error })
  if (!data) throw new ApiError(428, "Önce Profilim sayfasından Claude API anahtarınızı ekleyin")
  let key: string
  try {
    key = decryptKey(data.encrypted_key, userId)
  } catch {
    throw new ApiError(428, "Kayıtlı API anahtarı okunamadı. Lütfen Profilim sayfasından yeniden ekleyin")
  }
  return aiClient(key)
}

/** Translate SDK errors into messages the user can act on. */
export function aiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err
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
  console.error("AI request failed:", err)
  return new ApiError(500, "Yapay zeka isteği başarısız oldu")
}

interface AskOptions {
  system: string
  messages: Anthropic.Beta.BetaMessageParam[]
  effort?: "low" | "medium"
}

function openStream(client: Anthropic, { system, messages, effort = "medium" }: AskOptions) {
  return client.beta.messages.stream({
    model: MODEL,
    max_tokens: 16_000,
    output_config: { effort },
    system,
    messages,
    // If the model's safety classifier declines, the API retries on another model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  })
}

const REFUSED = "Claude bu isteği yanıtlamayı reddetti."

/** Ask and wait for the whole answer. */
export async function askText(client: Anthropic, options: AskOptions): Promise<string> {
  try {
    const message = await openStream(client, options).finalMessage()
    if (message.stop_reason === "refusal") throw new ApiError(422, REFUSED)
    return message.content.flatMap((b) => (b.type === "text" ? b.text : [])).join("").trim()
  } catch (err) {
    throw aiError(err)
  }
}

/**
 * Answer as a plain-text stream. Errors before the first word (bad key, rate
 * limit) reject, so the route can answer with a proper status code.
 * `onDone` receives the full text before the stream closes.
 */
export async function streamText(
  client: Anthropic,
  options: AskOptions,
  onDone?: (text: string) => Promise<void>
): Promise<Response> {
  const stream = openStream(client, options)
  const events = stream[Symbol.asyncIterator]()
  let full = ""

  const nextText = async (): Promise<string | null> => {
    for (;;) {
      const { value: event, done } = await events.next()
      if (done) return null
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") return event.delta.text
      if (event.type === "message_delta") {
        if (event.delta.stop_reason === "refusal") return `${full ? "\n\n" : ""}${REFUSED}`
        if (event.delta.stop_reason === "max_tokens") return "\n\n*(Yanıt uzunluk sınırında kesildi.)*"
      }
    }
  }

  let first: string | null
  try {
    first = await nextText()
  } catch (err) {
    throw aiError(err)
  }

  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for (let chunk = first; chunk !== null; chunk = await nextText()) {
          full += chunk
          controller.enqueue(encoder.encode(chunk))
        }
        if (full) await onDone?.(full)
        controller.close()
      } catch (err) {
        console.error("AI stream interrupted:", err)
        controller.error(err)
      }
    },
    cancel() {
      stream.abort()
    },
  })
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  })
}

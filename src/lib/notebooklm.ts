import { ApiError } from "@/lib/api"
import { googleAccessToken, googleSignIn } from "@/lib/google-token"

/**
 * Google's NotebookLM API (named "Gemini Notebook API", in public preview):
 * https://developers.google.com/notebook/docs. It must be enabled in the Google
 * Cloud project and its scope added to the consent screen, hence the switch.
 * It works with personal Google accounts only.
 */
export const NOTEBOOK_SCOPE = "https://www.googleapis.com/auth/notebook"
export const MAX_SOURCES = 50

const HOST = "https://notebook.googleapis.com"
const NOTEBOOK = /^notebooks\/[\w-]+$/

export const notebookEnabled = () => process.env.NOTEBOOKLM_API === "1"

export async function notebookAllowed(request: Request): Promise<boolean> {
  return (await googleSignIn(request)).scope.split(" ").includes(NOTEBOOK_SCOPE)
}

/** Access token of the user for the API. */
export async function notebookToken(request: Request): Promise<string> {
  if (!notebookEnabled()) throw new ApiError(503, "NotebookLM bağlantısı bu kurulumda açık değil")
  const { refreshToken, scope } = await googleSignIn(request)
  if (!scope.split(" ").includes(NOTEBOOK_SCOPE)) throw new ApiError(428, "Önce NotebookLM izni verin")
  return googleAccessToken(refreshToken)
}

async function call(token: string, path: string, body: BodyInit, contentType: string): Promise<{ name: string }> {
  const response = await fetch(HOST + path, {
    method: "POST", body, headers: { Authorization: `Bearer ${token}`, "Content-Type": contentType },
    signal: AbortSignal.timeout(120_000),
  })
  if (response.ok) return response.json() as Promise<{ name: string }>

  const detail = await response.text()
  console.error(`NotebookLM ${path.split("?")[0]} answered ${response.status}:`, detail.slice(0, 500))
  if (detail.includes("WORKSPACE_ACCOUNT_NOT_SUPPORTED")) {
    throw new ApiError(403, "NotebookLM bağlantısı kurumsal Google hesaplarında çalışmıyor. ZIP indirip elle yükleyebilirsiniz")
  }
  if (response.status === 429) throw new ApiError(429, "NotebookLM dakikalık sınırına ulaşıldı")
  if (response.status === 404) throw new ApiError(409, "NotebookLM hesabınız henüz açılmamış. notebooklm.google.com adresine bir kez girip tekrar deneyin")
  if (response.status === 401 || response.status === 403) {
    throw new ApiError(403, "Google bu işleme izin vermedi. NotebookLM API'sinin etkin olduğundan emin olun ya da ZIP indirip elle yükleyin")
  }
  throw new ApiError(502, "NotebookLM şu an yanıt vermiyor, biraz sonra tekrar deneyin")
}

const postJson = (token: string, path: string, body: unknown) => call(token, path, JSON.stringify(body), "application/json")

/** Returns the resource name, "notebooks/<id>". */
export async function createNotebook(token: string, name: string): Promise<string> {
  return (await postJson(token, "/v1/notebooks", { display_name: name.slice(0, 200) })).name
}

export function parseNotebook(value: unknown): string {
  if (typeof value !== "string" || !NOTEBOOK.test(value)) throw new ApiError(400, "Geçersiz defter")
  return value
}

export async function addTextSource(token: string, notebook: string, name: string, content: string): Promise<void> {
  await postJson(token, `/v1/${notebook}/sources`, { display_name: name, mime_type: "text/markdown", text_content: { content } })
}

export async function addPdfSource(token: string, notebook: string, name: string, pdf: Buffer): Promise<void> {
  const boundary = `source-${crypto.randomUUID()}`
  const part = (type: string) => `--${boundary}\r\nContent-Type: ${type}\r\n\r\n`
  const body = Buffer.concat([
    Buffer.from(part("application/json; charset=UTF-8")),
    Buffer.from(JSON.stringify({ source: { displayName: name.slice(0, 500) } })),
    Buffer.from(`\r\n${part("application/pdf")}`), pdf, Buffer.from(`\r\n--${boundary}--\r\n`),
  ])
  await call(token, `/upload/v1/${notebook}/sources:upload?uploadType=multipart`, body, `multipart/related; boundary=${boundary}`)
}

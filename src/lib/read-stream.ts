import { errorMessage } from "@/lib/fetch-json"

/** POST and read a plain-text streaming answer; `onText` gets the text so far. */
export async function postStream(
  url: string,
  body: unknown,
  onText: (text: string) => void,
  signal?: AbortSignal,
  onHeaders?: (headers: Headers) => void
): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok || !res.body) throw new Error(await errorMessage(res))
  onHeaders?.(res.headers)
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let text = ""
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return text
    text += value
    onText(text)
  }
}

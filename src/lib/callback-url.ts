/** The path to return to after signing in; anything that could leave this site becomes the start page. */
export function safeCallback(value: unknown): string {
  if (typeof value !== "string") return "/"
  try {
    const base = "http://app.invalid"
    const url = new URL(value, base)
    return value.startsWith("/") && url.origin === base ? url.pathname + url.search : "/"
  } catch {
    return "/"
  }
}

/**
 * GET a JSON endpoint for React Query. Throws on an error status, so an error
 * body never ends up being rendered as if it were the expected data.
 */
export async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(await errorMessage(res))
  return res.json() as Promise<T>
}

/** Send a request and return its JSON; throws with the server's message on failure. */
export async function sendJson<T = { ok: true }>(
  url: string,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  body?: unknown
): Promise<T> {
  const res = await fetch(url, body === undefined
    ? { method }
    : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(await errorMessage(res))
  return res.json() as Promise<T>
}

export async function errorMessage(res: Response): Promise<string> {
  const data = await res.json().catch(() => null) as { error?: string } | null
  return data?.error ?? `İstek başarısız (${res.status})`
}

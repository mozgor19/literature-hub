/**
 * OpenAlex access.
 *
 * Without a key, list queries share a small daily budget with everyone on the
 * same IP address, and on Vercel that is usually spent. Single-record requests
 * (`/W123`, `/doi:...`) are free, so callers prefer them.
 */
const MAX_WAIT = 2000

/** GET /works<path>. Null means "no such record"; an outage or a spent budget throws. */
export async function openAlex<T>(
  path: string,
  params: Record<string, string>,
  { revalidate, retry = true, useKey = true }: { revalidate?: number; retry?: boolean; useKey?: boolean } = {}
): Promise<T | null> {
  const query = new URLSearchParams(params)
  if (process.env.CROSSREF_CONTACT_EMAIL) query.set("mailto", process.env.CROSSREF_CONTACT_EMAIL)
  const key = useKey && process.env.OPENALEX_API_KEY?.trim()
  const res = await fetch(`https://api.openalex.org/works${path}?${query}`, {
    headers: { Accept: "application/json", ...(key && { Authorization: `Bearer ${key}` }) },
    signal: AbortSignal.timeout(8000),
    ...(revalidate && { next: { revalidate } }),
  })
  if (res.status === 404) return null
  if (res.status === 401 && key) {
    console.error("OpenAlex rejected OPENALEX_API_KEY; continuing without it")
    return openAlex(path, params, { revalidate, retry, useKey: false })
  }
  if (res.status === 429 && retry) {
    const wait = Number(res.headers.get("retry-after") ?? 1) * 1000
    if (wait <= MAX_WAIT) {
      await new Promise((resolve) => setTimeout(resolve, wait))
      return openAlex(path, params, { revalidate, retry: false, useKey })
    }
  }
  if (!res.ok) throw new Error(`OpenAlex answered ${res.status}`)
  return await res.json() as T
}

/** Path of the record for a DOI. */
export const doiPath = (doi: string) => `/doi:${encodeURIComponent(doi)}`

export interface OpenAlexKeyword { display_name?: string | null; score?: number | null }

/** The most relevant keywords, lower-cased. */
export function keywordTags(keywords: OpenAlexKeyword[] | undefined): string[] {
  const names = (keywords ?? [])
    .filter((k) => (k.score ?? 0) >= 0.5)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .map((k) => (k.display_name ?? "").trim().toLowerCase())
    .filter(Boolean)
  return [...new Set(names)].slice(0, 8)
}

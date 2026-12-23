import { ApiError } from "@/lib/api"
import { normalizeDoi } from "@/lib/similarity"

export interface Reference {
  title: string
  authors: string | null
  year: number | null
  url: string | null
  doi: string | null
}

const DAY = 24 * 60 * 60
const MAX_REFERENCES = 200

/**
 * GET JSON through Next's data cache; reference lists practically never change.
 * Null means "unknown paper"; an outage throws.
 */
async function getJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
    next: { revalidate: 7 * DAY },
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`)
  return await res.json() as T
}

function mailto(): string {
  const email = process.env.CROSSREF_CONTACT_EMAIL
  return email ? `&mailto=${encodeURIComponent(email)}` : ""
}

interface OpenAlexWork {
  id: string
  title?: string | null
  doi?: string | null
  publication_year?: number | null
  authorships?: Array<{ author?: { display_name?: string | null } | null }>
}

async function fromOpenAlex(doi: string): Promise<Reference[]> {
  const work = await getJson<{ referenced_works?: string[] }>(
    `https://api.openalex.org/works/doi:${encodeURIComponent(doi)}?select=referenced_works${mailto()}`
  )
  const ids = (work?.referenced_works ?? [])
    .map((id) => id.split("/").pop() ?? "")
    .filter((id) => /^W\d+$/.test(id))
    .slice(0, MAX_REFERENCES)
  if (ids.length === 0) return []

  const batches: string[][] = []
  for (let i = 0; i < ids.length; i += 50) batches.push(ids.slice(i, i + 50))
  const pages = await Promise.all(batches.map((batch) =>
    getJson<{ results?: OpenAlexWork[] }>(
      `https://api.openalex.org/works?filter=openalex:${batch.join("|")}&per-page=50&select=id,title,doi,publication_year,authorships${mailto()}`
    )
  ))
  return pages.flatMap((page) => page?.results ?? [])
    .filter((ref) => ref.title)
    .map((ref) => {
      const names = (ref.authorships ?? []).map((a) => a.author?.display_name).filter(Boolean)
      return {
        title: ref.title!,
        authors: names.length > 3 ? `${names.slice(0, 3).join(", ")} vd.` : names.join(", ") || null,
        year: ref.publication_year ?? null,
        doi: normalizeDoi(ref.doi),
        url: ref.doi ?? ref.id,
      }
    })
    .sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
}

interface CrossrefReference {
  DOI?: string
  "article-title"?: string
  "volume-title"?: string
  unstructured?: string
  author?: string
  year?: string
}

async function fromCrossref(doi: string): Promise<Reference[]> {
  const data = await getJson<{ message?: { reference?: CrossrefReference[] } }>(
    `https://api.crossref.org/works/${encodeURIComponent(doi)}`
  )
  return (data?.message?.reference ?? []).slice(0, MAX_REFERENCES).flatMap((ref) => {
    const title = ref["article-title"] ?? ref["volume-title"] ?? ref.unstructured ?? ref.DOI
    if (!title) return []
    const year = Number(ref.year?.slice(0, 4))
    return [{
      title,
      authors: ref.author ?? null,
      year: Number.isInteger(year) && year > 0 ? year : null,
      doi: ref.DOI?.toLowerCase() ?? null,
      url: ref.DOI ? `https://doi.org/${ref.DOI}` : null,
    }]
  })
}

/** The reference list of a paper: OpenAlex first, Crossref when it has none. */
export async function fetchReferences(doi: string): Promise<Reference[]> {
  let failed = false
  for (const source of [fromOpenAlex, fromCrossref]) {
    try {
      const references = await source(doi)
      if (references.length > 0) return references
    } catch (err) {
      failed = true
      console.error("Reference lookup failed:", err)
    }
  }
  if (failed) throw new ApiError(502, "Referans servislerine ulaşılamadı, biraz sonra tekrar deneyin")
  return []
}

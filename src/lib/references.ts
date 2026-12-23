import { ApiError } from "@/lib/api"
import { doiPath, openAlex } from "@/lib/openalex"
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

interface OpenAlexWork {
  id: string
  title?: string | null
  doi?: string | null
  publication_year?: number | null
  authorships?: Array<{ author?: { display_name?: string | null } | null }>
}

const WORK_FIELDS = "id,title,doi,publication_year,authorships"
const PARALLEL = 10
const CACHE = { revalidate: 30 * DAY }

/** Details of the referenced works, in one list query if possible, otherwise one free request each. */
async function fetchWorks(ids: string[]): Promise<OpenAlexWork[]> {
  try {
    const batches: string[][] = []
    for (let i = 0; i < ids.length; i += 50) batches.push(ids.slice(i, i + 50))
    const pages = await Promise.all(batches.map((batch) => openAlex<{ results?: OpenAlexWork[] }>(
      "", { filter: `openalex:${batch.join("|")}`, "per-page": "50", select: WORK_FIELDS }, { ...CACHE, retry: false }
    )))
    return pages.flatMap((page) => page?.results ?? [])
  } catch (err) {
    console.warn("Reference batch failed, fetching one by one:", String(err))
  }

  const works: OpenAlexWork[] = []
  let failure: unknown
  for (let i = 0; i < ids.length; i += PARALLEL) {
    const results = await Promise.allSettled(ids.slice(i, i + PARALLEL).map((id) =>
      openAlex<OpenAlexWork>(`/${id}`, { select: WORK_FIELDS }, CACHE)))
    for (const [j, result] of results.entries()) {
      if (result.status === "fulfilled" && result.value) works.push(result.value)
      else if (result.status === "rejected") {
        failure = result.reason
        // Keep the entry, so that the list doesn't silently get shorter.
        const id = ids[i + j]
        works.push({ id: `https://openalex.org/${id}`, title: `OpenAlex kaydı ${id}` })
      }
    }
    if (results.every((r) => r.status === "rejected")) throw failure
  }
  return works
}

/** `path`: the paper's record, see doiPath. */
async function fromOpenAlex(path: string): Promise<Reference[]> {
  const work = await openAlex<{ referenced_works?: string[] }>(path, { select: "referenced_works" }, CACHE)
  const ids = (work?.referenced_works ?? [])
    .map((id) => id.split("/").pop() ?? "")
    .filter((id) => /^W\d+$/.test(id))
    .slice(0, MAX_REFERENCES)
  if (ids.length === 0) return []

  return (await fetchWorks(ids))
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

interface ScholarReference {
  title?: string | null
  year?: number | null
  authors?: Array<{ name?: string | null }>
  externalIds?: { DOI?: string; ArXiv?: string } | null
  url?: string | null
}

async function fromSemanticScholar(doi: string): Promise<Reference[]> {
  const data = await getJson<{ data?: Array<{ citedPaper?: ScholarReference | null }> | null }>(
    `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(`DOI:${doi}`)}/references` +
    `?fields=title,year,authors,externalIds,url&limit=${MAX_REFERENCES}`
  )
  return (data?.data ?? []).flatMap(({ citedPaper: ref }) => {
    if (!ref?.title) return []
    const names = (ref.authors ?? []).map((a) => a.name).filter(Boolean)
    const refDoi = ref.externalIds?.DOI
    return [{
      title: ref.title,
      authors: names.length > 3 ? `${names.slice(0, 3).join(", ")} vd.` : names.join(", ") || null,
      year: ref.year ?? null,
      doi: refDoi?.toLowerCase() ?? null,
      url: refDoi
        ? `https://doi.org/${refDoi}`
        : ref.externalIds?.ArXiv ? `https://arxiv.org/abs/${ref.externalIds.ArXiv}` : ref.url ?? null,
    }]
  })
}

/**
 * The reference list of a paper from the first service that has one.
 * `workId` is its OpenAlex record, if already known from the citation count.
 */
export async function fetchReferences({ doi, workId }: { doi: string | null; workId: string | null }): Promise<Reference[]> {
  const path = workId ? `/${workId}` : doi && doiPath(doi)
  const sources = [
    path && (() => fromOpenAlex(path)),
    doi && (() => fromCrossref(doi)),
    doi && (() => fromSemanticScholar(doi)),
  ]
  let failed = false
  for (const source of sources) {
    if (!source) continue
    try {
      const references = await source()
      if (references.length > 0) return references
    } catch (err) {
      failed = true
      console.error("Reference lookup failed:", err)
    }
  }
  if (failed) throw new ApiError(502, "Referans listesi şu an alınamadı, biraz sonra tekrar deneyin")
  return []
}

import { ApiError } from "@/lib/api"
import { doiPath, openAlex } from "@/lib/openalex"
import { normalizeDoi, normalizeTitle } from "@/lib/similarity"

export interface Reference {
  title: string
  authors: string | null
  year: number | null
  url: string | null
  doi: string | null
}

export interface ReferenceList {
  references: Reference[]
  /** True for the paper's own list, in its order. Others only have what they could match. */
  complete: boolean
  /** True when a source was not reachable, so the list may have gaps. */
  failed: boolean
}

const DAY = 24 * 60 * 60
const MAX_REFERENCES = 500

const RETRY_AFTER = 1000

/**
 * GET through Next's data cache; reference lists practically never change.
 * Null means "unknown paper"; an outage throws. A busy service is asked once more,
 * because the fallbacks have shorter lists.
 */
async function get(url: string, accept: string, retry = true): Promise<Response | null> {
  const res = await fetch(url, {
    headers: { Accept: accept },
    signal: AbortSignal.timeout(10_000),
    next: { revalidate: 7 * DAY },
  })
  if (res.status === 404) return null
  if (retry && (res.status === 429 || res.status >= 500)) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER))
    return get(url, accept, false)
  }
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`)
  return res
}

async function getJson<T>(url: string): Promise<T | null> {
  return await (await get(url, "application/json"))?.json() as T ?? null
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

/** Called when a source was not reachable and the list has a gap because of that. */
type OnGap = () => void

/** Details of the referenced works, in one list query if possible, otherwise one free request each. */
async function fetchWorks(ids: string[], onGap: OnGap): Promise<OpenAlexWork[]> {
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
        onGap()
        // Keep the entry, so that the list doesn't silently get shorter.
        const id = ids[i + j]
        works.push({ id: `https://openalex.org/${id}`, title: `OpenAlex kaydı ${id}` })
      }
    }
    if (results.every((r) => r.status === "rejected")) throw failure
  }
  return works
}

const shortNames = (names: string[]) =>
  names.length > 3 ? `${names.slice(0, 3).join(", ")} vd.` : names.join(", ") || null

const fromWork = (work: OpenAlexWork): Reference => ({
  title: plain(work.title) ?? "",
  authors: shortNames((work.authorships ?? []).flatMap((a) => a.author?.display_name ?? [])),
  year: work.publication_year ?? null,
  doi: normalizeDoi(work.doi),
  url: work.doi ?? work.id,
})

async function fromOpenAlex(ids: string[], onGap: OnGap): Promise<Reference[]> {
  return (await fetchWorks(ids, onGap))
    .map(fromWork)
    .filter((ref) => ref.title)
    .sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
}

interface CrossrefReference {
  key?: string
  DOI?: string
  "article-title"?: string
  "volume-title"?: string
  "journal-title"?: string
  unstructured?: string
  author?: string
  year?: string
}

interface CrossrefWork {
  DOI: string
  title?: string[]
  author?: Array<{ given?: string; family?: string; name?: string }>
  issued?: { "date-parts"?: Array<Array<number | null>> }
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

/** Text without its markup and HTML entities. */
function plain(value: string | undefined | null): string | null {
  if (!value) return null
  return value
    .replace(/<[^>]+>/g, "")
    .replace(/&#(x?)([\da-f]{1,6});/gi, (_, hex, code) => {
      const point = parseInt(code, hex ? 16 : 10)
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ""
    })
    .replace(/&(\w+);/g, (all, name) => ENTITIES[name] ?? all)
    .replace(/<\/?[a-z][^<>]*>/gi, "") // markup that was escaped
    .replace(/\s+/g, " ")
    .trim() || null
}

/** Put "ref10, ref11, …, ref1" into the paper's order; other kinds of keys stay as they are. */
function inPaperOrder(references: CrossrefReference[]): CrossrefReference[] {
  const numbered = references.map((ref) => ({ ref, n: Number(ref.key?.match(/(\d+)$/)?.[1]) }))
    .sort((a, b) => a.n - b.n)
  return numbered.every(({ n }, i) => n === i + 1) ? numbered.map(({ ref }) => ref) : references
}

/** Title, authors and year by DOI: from Crossref in batches, the rest from OpenAlex. */
async function fetchDetails(dois: string[], onGap: OnGap): Promise<Map<string, Reference>> {
  const details = new Map<string, Reference>()
  const listable = dois.filter((doi) => !doi.includes(",")) // a comma separates filters
  const batches: string[][] = []
  for (let i = 0; i < listable.length; i += 50) batches.push(listable.slice(i, i + 50))
  const pages = await Promise.allSettled(batches.map((batch) => getJson<{ message?: { items?: CrossrefWork[] } }>(
    `https://api.crossref.org/works?${new URLSearchParams({
      filter: batch.map((doi) => `doi:${doi}`).join(","), rows: "50", select: "DOI,title,author,issued",
    })}`
  )))
  for (const page of pages) {
    // Not a gap yet: OpenAlex is asked for what is missing.
    if (page.status === "rejected") console.warn("Reference details failed:", String(page.reason))
    for (const work of page.status === "fulfilled" ? page.value?.message?.items ?? [] : []) {
      const title = plain(work.title?.[0])
      const doi = work.DOI.toLowerCase()
      if (title) details.set(doi, {
        title, doi, url: `https://doi.org/${doi}`,
        authors: shortNames((work.author ?? []).flatMap((a) =>
          plain(a.name ?? [a.given, a.family].filter(Boolean).join(" ")) ?? [])),
        year: work.issued?.["date-parts"]?.[0]?.[0] ?? null,
      })
    }
  }

  const missing = dois.filter((doi) => !details.has(doi))
  for (let i = 0; i < missing.length; i += PARALLEL) {
    await Promise.all(missing.slice(i, i + PARALLEL).map(async (doi) => {
      const work = await openAlex<OpenAlexWork>(doiPath(doi), { select: WORK_FIELDS }, CACHE).catch(() => { onGap(); return null })
      if (work?.title) details.set(doi, { ...fromWork(work), doi, url: `https://doi.org/${doi}` })
    }))
  }
  return details
}

/** The list the publisher deposited: every entry, also books and others without a DOI. */
async function fromCrossref(doi: string, onGap: OnGap): Promise<Reference[]> {
  const data = await getJson<{ message?: { reference?: CrossrefReference[] } }>(
    `https://api.crossref.org/works/${encodeURIComponent(doi)}`
  )
  const list = inPaperOrder(data?.message?.reference ?? []).slice(0, MAX_REFERENCES)
  if (list.length === 0) return []
  const details = await fetchDetails([...new Set(list.flatMap((ref) => ref.DOI?.toLowerCase() ?? []))], onGap)

  return list.map((ref, i) => {
    const refDoi = ref.DOI?.toLowerCase() ?? null
    const found = refDoi && details.get(refDoi)
    if (found) return found
    const title = plain(ref["article-title"]) ?? plain(ref["volume-title"]) ?? plain(ref.unstructured)
      ?? plain(ref["journal-title"]) ?? refDoi ?? `Kaynak ${i + 1}`
    const year = Number(ref.year?.slice(0, 4))
    return {
      title,
      authors: plain(ref.author),
      year: Number.isInteger(year) && year > 0 ? year : null,
      doi: refDoi,
      url: refDoi && `https://doi.org/${refDoi}`,
    }
  })
}

const BIB_ITEM = /<li[^>]*class="[^"]*\bltx_bibitem\b[^>]*>([\s\S]*?)<\/li>/g
const BIB_BLOCK = /<span[^>]*class="[^"]*\bltx_bibblock\b[^>]*>/

/** The bibliography in the HTML version of an arXiv paper. */
export function parseArxivBibliography(html: string): Reference[] {
  return [...html.matchAll(BIB_ITEM)].slice(0, MAX_REFERENCES).map((match, i) => {
    const item = match[1].replace(/<math[^>]*\balttext="([^"]*)"[\s\S]*?<\/math>/g, "$1")
    const blocks = item.split(BIB_BLOCK).slice(1).filter((block) => !/^\s*Cited by/i.test(block))
      .map((block) => plain(block)).filter((block): block is string => !!block)
    const all = blocks.join(" ")

    // Styles differ: either `authors, “title,” venue`, or one block each for authors, title and venue.
    const quoted = all.match(/^(.*?)[“"]([^”"]{8,}?)[,.]?[”"]([\s\S]*)$/)
    const [authors, title, rest] = quoted
      ? quoted.slice(1)
      : blocks.length > 1 ? [blocks[0], blocks[1], blocks.slice(2).join(" ") || blocks[0]] : ["", all, all]
    const titleYear = title.match(/,\s*((?:19|20)\d{2})[a-z]?[\s.]*$/)
    const arxivId = all.match(/(?:arXiv:|abs\/)\s*(\d{4}\.\d{4,5})/i)?.[1]
    const linked = item.match(/href="https?:\/\/(?:dx\.)?doi\.org\/([^"]+)"/i)?.[1]
    const doi = linked ? decodeURIComponent(linked).toLowerCase() : arxivId ? `10.48550/arxiv.${arxivId}` : null
    return {
      title: title.slice(0, titleYear?.index).replace(/[\s.,]+$/, "") || `Kaynak ${i + 1}`,
      authors: authors.replace(/\s*\(\d{4}[a-z]?\)/, "").replace(/[\s.,]+$/, "") || null,
      year: Number(rest.match(/(?<![\d.:/])(?:19|20)\d{2}(?![\d.]\d)/g)?.at(-1) ?? titleYear?.[1]) || null,
      doi,
      url: doi && `https://doi.org/${doi}`,
    }
  })
}

/** The paper's own list from arXiv; links come from the matching OpenAlex records. */
async function fromArxiv(arxivId: string, openAlexIds: string[], onGap: OnGap): Promise<Reference[]> {
  for (const site of ["https://arxiv.org/html", "https://ar5iv.labs.arxiv.org/html"]) {
    const html = await (await get(`${site}/${arxivId}`, "text/html"))?.text()
    const references = html ? parseArxivBibliography(html) : []
    if (references.length === 0) continue
    if (openAlexIds.length === 0) return references
    const known = await fromOpenAlex(openAlexIds, onGap).catch(() => { onGap(); return [] })
    const byTitle = new Map(known.map((ref) => [normalizeTitle(ref.title), ref]))
    return references.map((ref) => {
      const match = byTitle.get(normalizeTitle(ref.title))
      return ref.url || !match ? ref : { ...ref, doi: match.doi, url: match.url, year: ref.year ?? match.year }
    })
  }
  return []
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
    const refDoi = ref.externalIds?.DOI
    return [{
      title: ref.title,
      authors: shortNames((ref.authors ?? []).flatMap((a) => a.name ?? [])),
      year: ref.year ?? null,
      doi: refDoi?.toLowerCase() ?? null,
      url: refDoi
        ? `https://doi.org/${refDoi}`
        : ref.externalIds?.ArXiv ? `https://arxiv.org/abs/${ref.externalIds.ArXiv}` : ref.url ?? null,
    }]
  })
}

/**
 * The reference list of a paper. The publisher's list wins, because the other
 * services only know the references they could match to a record of their own.
 * Preprints have the list in their arXiv page. Failing both, the longer of the
 * other services' lists is used.
 *
 * `workId` is the paper's OpenAlex record, if already known from the citation count.
 */
export async function fetchReferences({ doi, workId }: { doi: string | null; workId: string | null }): Promise<ReferenceList> {
  let failed = false
  const onGap = () => { failed = true }
  const attempt = async <T>(lookup: Promise<T>): Promise<T | null> => {
    try {
      return await lookup
    } catch (err) {
      failed = true
      console.error("Reference lookup failed:", err)
      return null
    }
  }

  const path = workId ? `/${workId}` : doi && doiPath(doi)
  const work = path ? await attempt(openAlex<{ doi?: string | null; referenced_works?: string[] }>(
    path, { select: "doi,referenced_works" }, CACHE
  )) : null
  const ids = (work?.referenced_works ?? [])
    .map((id) => id.split("/").pop() ?? "")
    .filter((id) => /^W\d+$/.test(id))
    .slice(0, MAX_REFERENCES)

  // For a preprint, OpenAlex may know the published version, which has a publisher's list.
  const publisherDois = [...new Set([doi, normalizeDoi(work?.doi)])]
    .filter((d): d is string => !!d && !d.toLowerCase().startsWith("10.48550/"))
  for (const publisherDoi of publisherDois) {
    const references = await attempt(fromCrossref(publisherDoi, onGap))
    // A deposit shorter than what OpenAlex found is only a part of the list.
    if (references?.length && references.length >= ids.length) return { references, complete: true, failed }
  }

  const arxivId = doi?.match(/^10\.48550\/arxiv\.(.+)$/i)?.[1]
  const own = arxivId ? await attempt(fromArxiv(arxivId, ids, onGap)) : null
  if (own?.length) return { references: own, complete: true, failed }

  const [openAlexList, scholarList] = await Promise.all([
    ids.length > 0 ? attempt(fromOpenAlex(ids, onGap)) : null,
    doi ? attempt(fromSemanticScholar(doi)) : null,
  ])
  const references = [openAlexList ?? [], scholarList ?? []].sort((a, b) => b.length - a.length)[0]
  if (references.length === 0 && failed) {
    throw new ApiError(502, "Referans listesi şu an alınamadı, biraz sonra tekrar deneyin")
  }
  return { references, complete: false, failed }
}

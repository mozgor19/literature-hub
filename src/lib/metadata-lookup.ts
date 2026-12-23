/**
 * Crossref + arXiv metadata lookup.
 *
 * All network calls include:
 *  - Polite User-Agent (CROSSREF_CONTACT_EMAIL env var)
 *  - 8-second AbortSignal timeout
 *  - Per-process in-memory cache (TTL: 24 h)
 *
 * The caller decides which source to try; this module never throws —
 * every function returns null on failure.
 */

export type LookupSource = "crossref" | "crossref-title" | "arxiv" | "openalex" | "openalex-title"
export type LookupFieldSource = "crossref" | "crossref-title" | "arxiv" | "openalex" | "openalex-title"

export interface AuthorDetail {
  name: string
  orcid: string | null   // bare ID, e.g. "0000-0001-2345-6789"
  openAlexId?: string | null
  profileUrl?: string | null
}

export interface LookupResult {
  title: string | null
  authors: string | null
  year: number | null
  abstract: string | null
  tags: string[]
  sourceUrl: string | null
  doi: string | null
  journal: string | null
  lookupSource: LookupSource
  fieldSources: Partial<Record<"title" | "authors" | "year" | "abstract" | "tags" | "journal", LookupFieldSource>>
  authorDetails: AuthorDetail[]  // per-author structured data; may be empty
}

// ─── In-process cache (per Vercel function instance, TTL 24 h) ───────────────
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const cache = new Map<string, { data: LookupResult; ts: number }>()

function getCached(key: string): LookupResult | null {
  const entry = cache.get(key)
  if (!entry) return null
  if (Date.now() - entry.ts > CACHE_TTL_MS) { cache.delete(key); return null }
  return entry.data
}

function setCached(key: string, data: LookupResult): void {
  cache.set(key, { data, ts: Date.now() })
}

// ─── Shared helpers ───────────────────────────────────────────────────────────

function politeHeaders() {
  const email = process.env.CROSSREF_CONTACT_EMAIL ?? "noreply@example.com"
  return {
    "User-Agent": `LiteratureHub/1.0 (mailto:${email})`,
    Accept: "application/json",
  }
}

function timeout8s() {
  return AbortSignal.timeout(8000)
}

function stripHtml(text: string): string {
  return text.replace(/<[^>]+>/g, " ").replace(/&[^;\s]+;/g, " ").replace(/\s+/g, " ").trim()
}

function uniqueTags(tags: string[]): string[] {
  return [...new Set(tags.map(t => t.trim().toLowerCase()).filter(Boolean))]
}

function cleanDoi(raw: string): string {
  return raw.replace(/[.,;:)>\]]+$/, "").trim()
}

function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function cleanOrcid(raw: string | null | undefined): string | null {
  if (!raw) return null
  const cleaned = raw.replace(/^https?:\/\/orcid\.org\//i, "").trim()
  return /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i.test(cleaned) ? cleaned.toUpperCase() : null
}

function mergeAuthorDetails(primary: AuthorDetail[], fallback: AuthorDetail[]): AuthorDetail[] {
  const merged = primary.map((detail) => ({ ...detail }))

  for (const fallbackDetail of fallback) {
    const normalized = normalizeName(fallbackDetail.name)
    const existing = merged.find((detail) => normalizeName(detail.name) === normalized)

    if (existing) {
      existing.orcid = existing.orcid ?? fallbackDetail.orcid ?? null
      existing.openAlexId = existing.openAlexId ?? fallbackDetail.openAlexId ?? null
      existing.profileUrl = existing.profileUrl ?? fallbackDetail.profileUrl ?? null
    } else {
      merged.push(fallbackDetail)
    }
  }

  return merged
}

function mergeLookup(primary: LookupResult | null, fallback: LookupResult | null): LookupResult | null {
  if (!primary) return fallback
  if (!fallback) return primary

  const result: LookupResult = {
    ...primary,
    title: primary.title ?? fallback.title,
    authors: primary.authors ?? fallback.authors,
    year: primary.year ?? fallback.year,
    abstract: primary.abstract ?? fallback.abstract,
    tags: primary.tags.length > 0 ? primary.tags : fallback.tags,
    sourceUrl: primary.sourceUrl ?? fallback.sourceUrl,
    doi: primary.doi ?? fallback.doi,
    journal: primary.journal ?? fallback.journal,
    fieldSources: { ...primary.fieldSources },
    authorDetails: mergeAuthorDetails(primary.authorDetails, fallback.authorDetails),
  }

  for (const [field, source] of Object.entries(fallback.fieldSources)) {
    const key = field as keyof LookupResult["fieldSources"]
    if (!result.fieldSources[key]) result.fieldSources[key] = source
  }

  return result
}

function abstractFromInvertedIndex(index: Record<string, number[]> | null | undefined): string | null {
  if (!index) return null
  const words: Array<[number, string]> = []
  for (const [word, positions] of Object.entries(index)) {
    for (const position of positions) {
      words.push([position, word])
    }
  }
  if (words.length === 0) return null
  return words
    .sort((a, b) => a[0] - b[0])
    .map(([, word]) => word)
    .join(" ")
    .slice(0, 2000)
}

// ─── Crossref ─────────────────────────────────────────────────────────────────

interface CrossrefAuthor {
  given?: string
  family?: string
  name?: string
  ORCID?: string              // e.g. "http://orcid.org/0000-0001-2345-6789"
  "authenticated-orcid"?: boolean
}
interface CrossrefMessage {
  DOI?: string
  title?: string[]
  author?: CrossrefAuthor[]
  abstract?: string
  subject?: string[]
  URL?: string
  "container-title"?: string[]
  issued?: { "date-parts"?: number[][] }
  published?: { "date-parts"?: number[][] }
  published_print?: { "date-parts"?: number[][] }
  published_online?: { "date-parts"?: number[][] }
}

function parseCrossref(msg: CrossrefMessage, source: LookupSource): LookupResult {
  const title = msg.title?.[0]?.trim() ?? null

  // Extract structured author details (name + ORCID where available)
  const authorDetails: AuthorDetail[] = (msg.author ?? []).map(a => {
    const name = a.name?.trim() ?? [a.given, a.family].filter(Boolean).join(" ").trim()
    const orcid = cleanOrcid(a.ORCID)
    return { name, orcid }
  }).filter(ad => ad.name.length > 0)

  const authors = authorDetails.length > 0
    ? authorDetails.map(ad => ad.name).filter(Boolean).join(", ")
    : null

  const abstract = msg.abstract ? stripHtml(msg.abstract).slice(0, 2000) : null
  const tags = uniqueTags((msg.subject ?? []).slice(0, 8))
  const journal = msg["container-title"]?.[0]?.trim() ?? null
  const sourceUrl = msg.URL?.trim() ?? (msg.DOI ? `https://doi.org/${msg.DOI}` : null)
  const doi = msg.DOI ? cleanDoi(msg.DOI) : null

  const yearCandidates = [
    msg.issued?.["date-parts"]?.[0]?.[0],
    msg.published?.["date-parts"]?.[0]?.[0],
    msg.published_print?.["date-parts"]?.[0]?.[0],
    msg.published_online?.["date-parts"]?.[0]?.[0],
  ]
  const year = (yearCandidates.find(y => typeof y === "number") as number | undefined) ?? null

  const fieldSources: LookupResult["fieldSources"] = {}
  if (title) fieldSources.title = source
  if (authors) fieldSources.authors = source
  if (year) fieldSources.year = source
  if (abstract) fieldSources.abstract = source
  if (tags.length > 0) fieldSources.tags = source
  if (journal) fieldSources.journal = source

  return { title, authors, year, abstract, tags, sourceUrl, doi, journal, lookupSource: source, fieldSources, authorDetails }
}

export async function lookupByDoi(doi: string): Promise<LookupResult | null> {
  const cacheKey = `doi:${doi}`
  const cached = getCached(cacheKey)
  if (cached) return cached

  try {
    const res = await fetch(
      `https://api.crossref.org/works/${encodeURIComponent(doi)}`,
      { headers: politeHeaders(), signal: timeout8s() }
    )
    if (!res.ok) return null
    const payload = await res.json() as { message?: CrossrefMessage }
    if (!payload.message) return null
    const result = parseCrossref(payload.message, "crossref")
    setCached(cacheKey, result)
    return result
  } catch {
    return null
  }
}

// ─── Word-overlap similarity (Dice over 4+ char words) ───────────────────────

function similarity(a: string, b: string): number {
  const words = (s: string) => new Set(
    s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length >= 4)
  )
  const wa = words(a), wb = words(b)
  let shared = 0
  wa.forEach(w => wb.has(w) && shared++)
  return (wa.size + wb.size) > 0 ? (2 * shared) / (wa.size + wb.size) : 0
}

const TITLE_SEARCH_THRESHOLD = 0.60

export async function lookupByTitle(title: string): Promise<LookupResult | null> {
  const cacheKey = `title:${title.toLowerCase().slice(0, 80)}`
  const cached = getCached(cacheKey)
  if (cached) return cached

  try {
    const qs = new URLSearchParams({
      "query.title": title,
      rows: "3",
      select: "DOI,title,author,abstract,subject,issued,URL,container-title",
    })
    const res = await fetch(
      `https://api.crossref.org/works?${qs}`,
      { headers: politeHeaders(), signal: timeout8s() }
    )
    if (!res.ok) return null
    const payload = await res.json() as { message?: { items?: CrossrefMessage[] } }
    const items = payload.message?.items ?? []

    for (const item of items) {
      const candidateTitle = item.title?.[0] ?? ""
      if (similarity(title, candidateTitle) >= TITLE_SEARCH_THRESHOLD) {
        const result = parseCrossref(item, "crossref-title")
        setCached(cacheKey, result)
        return result
      }
    }
    return null
  } catch {
    return null
  }
}

// ─── OpenAlex ────────────────────────────────────────────────────────────────

interface OpenAlexAuthor {
  id?: string | null
  display_name?: string | null
  orcid?: string | null
}

interface OpenAlexAuthorship {
  author?: OpenAlexAuthor | null
}

interface OpenAlexWork {
  id?: string | null
  doi?: string | null
  title?: string | null
  publication_year?: number | null
  abstract_inverted_index?: Record<string, number[]> | null
  authorships?: OpenAlexAuthorship[]
  primary_location?: {
    landing_page_url?: string | null
    source?: { display_name?: string | null } | null
  } | null
  keywords?: Array<{ display_name?: string | null; score?: number | null }>
}

function parseOpenAlex(work: OpenAlexWork, source: Extract<LookupSource, "openalex" | "openalex-title">): LookupResult {
  const authorDetails: AuthorDetail[] = (work.authorships ?? [])
    .map((authorship) => {
      const author = authorship.author
      const name = author?.display_name?.trim() ?? ""
      if (!name) return null
      const openAlexId = author?.id?.replace(/^https?:\/\/openalex\.org\//i, "") ?? null
      const orcid = cleanOrcid(author?.orcid)
      return {
        name,
        orcid,
        openAlexId,
        profileUrl: orcid
          ? `https://orcid.org/${orcid}`
          : openAlexId
            ? `https://openalex.org/${openAlexId}`
            : null,
      }
    })
    .filter(Boolean) as AuthorDetail[]

  const authors = authorDetails.length > 0 ? authorDetails.map((detail) => detail.name).join(", ") : null
  // Keywords describe the paper itself; OpenAlex "concepts" gave tags like "context (archaeology)".
  const tags = uniqueTags((work.keywords ?? [])
    .filter((keyword) => (keyword.score ?? 0) >= 0.5)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 6)
    .map((keyword) => keyword.display_name ?? ""))
  const doi = work.doi ? cleanDoi(work.doi.replace(/^https?:\/\/doi\.org\//i, "")) : null
  const journal = work.primary_location?.source?.display_name?.trim() ?? null
  const sourceUrl = work.primary_location?.landing_page_url?.trim() ?? (doi ? `https://doi.org/${doi}` : null)
  const abstract = abstractFromInvertedIndex(work.abstract_inverted_index)

  const fieldSources: LookupResult["fieldSources"] = {}
  if (work.title) fieldSources.title = source
  if (authors) fieldSources.authors = source
  if (work.publication_year) fieldSources.year = source
  if (abstract) fieldSources.abstract = source
  if (tags.length > 0) fieldSources.tags = source
  if (journal) fieldSources.journal = source

  return {
    title: work.title?.trim() ?? null,
    authors,
    year: work.publication_year ?? null,
    abstract,
    tags,
    sourceUrl,
    doi,
    journal,
    lookupSource: source,
    fieldSources,
    authorDetails,
  }
}

async function fetchOpenAlexWorks(params: URLSearchParams): Promise<OpenAlexWork[]> {
  const email = process.env.CROSSREF_CONTACT_EMAIL
  if (email && !params.has("mailto")) params.set("mailto", email)
  const res = await fetch(`https://api.openalex.org/works?${params}`, {
    headers: { Accept: "application/json" },
    signal: timeout8s(),
  })
  if (!res.ok) return []
  const payload = await res.json() as { results?: OpenAlexWork[] }
  return payload.results ?? []
}

export async function lookupOpenAlexByDoi(doi: string): Promise<LookupResult | null> {
  const cacheKey = `openalex-doi:${doi}`
  const cached = getCached(cacheKey)
  if (cached) return cached

  try {
    const params = new URLSearchParams({
      filter: `doi:https://doi.org/${doi}`,
      "per-page": "1",
      select: "id,doi,title,publication_year,abstract_inverted_index,authorships,primary_location,keywords",
    })
    const [work] = await fetchOpenAlexWorks(params)
    if (!work) return null
    const result = parseOpenAlex(work, "openalex")
    setCached(cacheKey, result)
    return result
  } catch {
    return null
  }
}

export async function lookupOpenAlexByTitle(title: string): Promise<LookupResult | null> {
  const cacheKey = `openalex-title:${title.toLowerCase().slice(0, 80)}`
  const cached = getCached(cacheKey)
  if (cached) return cached

  try {
    const params = new URLSearchParams({
      search: title,
      "per-page": "3",
      select: "id,doi,title,publication_year,abstract_inverted_index,authorships,primary_location,keywords",
    })
    const works = await fetchOpenAlexWorks(params)
    for (const work of works) {
      if (work.title && similarity(title, work.title) >= TITLE_SEARCH_THRESHOLD) {
        const result = parseOpenAlex(work, "openalex-title")
        setCached(cacheKey, result)
        return result
      }
    }
    return null
  } catch {
    return null
  }
}

// ─── arXiv ────────────────────────────────────────────────────────────────────

function parseArxivXml(xml: string): LookupResult | null {
  // The Atom feed has a feed-level <title> (the query string) and per-paper
  // <title> inside each <entry>.  Always scope to the first <entry> block
  // to avoid picking up the feed title.
  const entryMatch = xml.match(/<entry[^>]*>([\s\S]*?)<\/entry>/)
  if (!entryMatch) return null
  const entry = entryMatch[1]

  // Helper: extract a tag's text content from within the entry block
  const get = (tag: string) =>
    entry.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`))?.[1]
      ?.replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim() ?? null

  const title = get("title")
  const summary = get("summary")
  const published = get("published")
  const year = published
    ? (() => { const y = Number(published.slice(0, 4)); return y >= 1900 ? y : null })()
    : null

  // Authors live in <author><name>…</name></author> inside the entry
  const authorMatches = [...entry.matchAll(/<author[^>]*>[\s\S]*?<name>([\s\S]+?)<\/name>[\s\S]*?<\/author>/g)]
  const authors = authorMatches.map(m => m[1].trim()).filter(Boolean).join(", ") || null

  const doiRaw = get("arxiv:doi")
  const doi = doiRaw ? cleanDoi(doiRaw) : null

  // Prefer the abs link; fall back to the <id> element (also an abs URL)
  const linkMatch = entry.match(/href="(https?:\/\/arxiv\.org\/abs\/[^"v]+)/)
  const idMatch = entry.match(/<id>(https?:\/\/arxiv\.org\/abs\/[^<v]+)/)
  const sourceUrl = linkMatch?.[1] ?? idMatch?.[1] ?? (doi ? `https://doi.org/${doi}` : null)

  if (!title && !authors) return null

  const fieldSources: LookupResult["fieldSources"] = {}
  if (title) fieldSources.title = "arxiv"
  if (authors) fieldSources.authors = "arxiv"
  if (year) fieldSources.year = "arxiv"
  if (summary) fieldSources.abstract = "arxiv"

  return {
    title, authors, year,
    abstract: summary?.slice(0, 2000) ?? null,
    tags: [],
    sourceUrl, doi, journal: null,
    lookupSource: "arxiv",
    fieldSources,
    authorDetails: [],  // arXiv feed doesn't provide ORCID
  }
}

export async function lookupByArxivId(arxivId: string): Promise<LookupResult | null> {
  // Strip version suffix for the cache key but use bare ID for the API
  const baseId = arxivId.replace(/v\d+$/, "")
  const cacheKey = `arxiv:${baseId}`
  const cached = getCached(cacheKey)
  if (cached) return cached

  try {
    const res = await fetch(
      `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(baseId)}`,
      {
        headers: { "User-Agent": `LiteratureHub/1.0 (mailto:${process.env.CROSSREF_CONTACT_EMAIL ?? "noreply@example.com"})` },
        signal: timeout8s(),
      }
    )
    if (!res.ok) return null
    const xml = await res.text()
    const result = parseArxivXml(xml)
    if (result) setCached(cacheKey, result)
    return result
  } catch {
    return null
  }
}

// ─── Convenience: try all available sources for a given set of IDs ────────────

export async function bestLookup(opts: {
  doi?: string | null
  arxivId?: string | null
  titleHint?: string | null
}): Promise<LookupResult | null> {
  const { doi, arxivId, titleHint } = opts

  // Run DOI and arXiv lookups in parallel when both are available
  if (doi && arxivId) {
    const [doiResult, openAlexResult, arxivResult] = await Promise.all([
      lookupByDoi(doi),
      lookupOpenAlexByDoi(doi),
      lookupByArxivId(arxivId),
    ])
    return mergeLookup(mergeLookup(doiResult, openAlexResult), arxivResult)
  }

  if (doi) {
    const [doiResult, openAlexResult] = await Promise.all([
      lookupByDoi(doi),
      lookupOpenAlexByDoi(doi),
    ])
    return mergeLookup(doiResult, openAlexResult)
  }
  if (arxivId) return await lookupByArxivId(arxivId)

  // Title search as last resort — only if we have a title guess
  if (titleHint && titleHint.length >= 12) {
    const [titleResult, openAlexResult] = await Promise.all([
      lookupByTitle(titleHint),
      lookupOpenAlexByTitle(titleHint),
    ])
    return mergeLookup(titleResult, openAlexResult)
  }

  return null
}

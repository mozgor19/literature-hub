import { supabase } from "@/lib/supabase"
import { extractArxivId, extractDoi } from "@/lib/identifiers"
import { normalizeTitle } from "@/lib/similarity"

/**
 * Citation counts.
 *
 * Every service counts differently, and a title search can hit another paper,
 * so a count is only comparable with an earlier one from the same record.
 * The first lookup pins an exact record ("openalex:W2626778328" or
 * "crossref:10.1109/..."), and only that record may update the count.
 */

export interface CitedArticle {
  id: string
  title: string
  year: number | null
  source_url: string | null
  citation_count: number | null
  citation_count_source: string | null
  citation_count_updated_at: string | null
}

export interface Citation { count: number; source: string }

const DAY = 24 * 60 * 60 * 1000
/** Within this period a count is final: refreshing does not ask the source again. */
export const CITATION_MAX_AGE = 30 * DAY
const PINNED = /^(openalex|crossref):(.+)$/

/** Null means "no such record"; an outage throws, so it is never taken for a missing paper. */
async function getJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`)
  return await res.json() as T
}

interface OpenAlexWork { id: string; title?: string | null; cited_by_count?: number; publication_year?: number | null }

function openAlexUrl(path: string, params: Record<string, string>): string {
  const mailto = process.env.CROSSREF_CONTACT_EMAIL
  return `https://api.openalex.org/works${path}?${new URLSearchParams({ ...params, ...(mailto && { mailto }) })}`
}

function fromWork(work: OpenAlexWork | null): Citation | null {
  const id = work?.id.split("/").pop()
  return id && typeof work?.cited_by_count === "number" ? { count: work.cited_by_count, source: `openalex:${id}` } : null
}

async function openAlexRecord(id: string): Promise<Citation | null> {
  return fromWork(await getJson<OpenAlexWork>(openAlexUrl(`/${id}`, { select: "id,cited_by_count" })))
}

async function crossrefRecord(doi: string): Promise<Citation | null> {
  const data = await getJson<{ message?: { "is-referenced-by-count"?: number } }>(
    `https://api.crossref.org/works/${encodeURIComponent(doi)}`
  )
  const count = data?.message?.["is-referenced-by-count"]
  return typeof count === "number" ? { count, source: `crossref:${doi}` } : null
}

/** Without an identifier only an identical title from (nearly) the same year is accepted. */
export function pickByTitle(works: OpenAlexWork[], title: string, year: number | null): OpenAlexWork | null {
  const wanted = normalizeTitle(title)
  return works
    .filter((w) => w.title && normalizeTitle(w.title) === wanted)
    .filter((w) => !year || !w.publication_year || Math.abs(w.publication_year - year) <= 1)
    .sort((a, b) => (b.cited_by_count ?? 0) - (a.cited_by_count ?? 0) || a.id.localeCompare(b.id))[0] ?? null
}

async function openAlexByTitle(title: string, year: number | null): Promise<Citation | null> {
  // Commas, colons and pipes are filter syntax in OpenAlex.
  const words = title.replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim()
  if (words.length < 12) return null
  const data = await getJson<{ results?: OpenAlexWork[] }>(openAlexUrl("", {
    filter: `title.search:${words}`, "per-page": "25", select: "id,title,cited_by_count,publication_year",
  }))
  return fromWork(pickByTitle(data?.results ?? [], title, year))
}

/** The count from the pinned record, or from the record this article resolves to. */
export async function lookupCitation(article: CitedArticle): Promise<Citation | null> {
  const [, source, record] = article.citation_count_source?.match(PINNED) ?? []
  if (source === "openalex") return openAlexRecord(record)
  if (source === "crossref") return crossrefRecord(record)

  const arxivId = extractArxivId(article.source_url)
  const doi = extractDoi(article.source_url) ?? (arxivId && `10.48550/arXiv.${arxivId}`)
  if (!doi) return openAlexByTitle(article.title, article.year)
  return await openAlexRecord(`doi:${encodeURIComponent(doi)}`) ?? await crossrefRecord(doi)
}

/** True when the count is missing, comes from an unpinned lookup, or is old. */
export function isCitationStale(article: CitedArticle, now = Date.now()): boolean {
  if (!article.citation_count_updated_at) return true
  if (article.citation_count !== null && !PINNED.test(article.citation_count_source ?? "")) return true
  return now - Date.parse(article.citation_count_updated_at) > CITATION_MAX_AGE
}

/**
 * The value to store. Papers don't lose citations: a lower number from the same
 * record is the index being rebuilt, so the known count is kept.
 */
export function nextCitation(article: CitedArticle, found: Citation | null) {
  const pinned = article.citation_count !== null && PINNED.test(article.citation_count_source ?? "")
  const previous = pinned
    ? { count: article.citation_count!, source: article.citation_count_source! }
    : null
  const next = found && previous ? { ...found, count: Math.max(found.count, previous.count) } : found ?? previous
  return {
    citation_count: next?.count ?? null,
    citation_count_source: next?.source ?? null,
    // Also set when nothing was found, so an unknown paper is not looked up on every visit.
    citation_count_updated_at: new Date().toISOString(),
  }
}

/** Look the count up and store it. Throws when the source can't be reached. */
export async function refreshCitation(article: CitedArticle) {
  const update = nextCitation(article, await lookupCitation(article))
  let query = supabase.from("articles").update(update).eq("id", article.id)
  // The link may have been edited during the lookup; that count would belong to the old paper.
  query = article.source_url === null ? query.is("source_url", null) : query.eq("source_url", article.source_url)
  const { error } = await query
  if (error) throw new Error(error.message)
  return update
}

const MAX_PER_REQUEST = 25
const PARALLEL = 5

/** Bring the stale counts among the given articles up to date; failures are retried on a later visit. */
export async function refreshStaleCitations(articles: CitedArticle[]): Promise<void> {
  const stale = articles.filter((a) => isCitationStale(a)).slice(0, MAX_PER_REQUEST)
  for (let i = 0; i < stale.length; i += PARALLEL) {
    const results = await Promise.allSettled(stale.slice(i, i + PARALLEL).map(refreshCitation))
    const failed = results.filter((r) => r.status === "rejected")
    if (failed.length > 0) {
      console.error("Citation refresh failed:", failed.map((r) => String(r.reason)))
      return // the source is struggling; don't pile on
    }
  }
}

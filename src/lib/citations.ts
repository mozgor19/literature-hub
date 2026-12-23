import { supabase } from "@/lib/supabase"
import { extractArxivId, extractDoi } from "@/lib/identifiers"
import { doiPath, openAlex } from "@/lib/openalex"
import { normalizeTitle, titleKey } from "@/lib/similarity"

/**
 * Citation counts.
 *
 * Every service counts differently, and a title search can hit another paper,
 * so a count is only comparable with an earlier one from the same record.
 * The first lookup pins an exact record, and only that record may update the count.
 *
 * A conference paper and its journal version are separate records, each with a
 * part of the citations. All versions are looked up and the papers citing any of
 * them are counted once. Stored as "openalex-works:W1+W2" (the pinned record
 * first) or "crossref:10.1109/..."; "openalex:W1" means that the other versions
 * have not been looked up yet.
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
const PINNED = /^(openalex|openalex-works|crossref):(.+)$/
const VERSIONS_PENDING = /^openalex:/
const MAX_VERSIONS = 20

interface OpenAlexWork {
  id: string
  title?: string | null
  cited_by_count?: number
  publication_year?: number | null
  authorships?: Array<{ author?: { display_name?: string | null } | null }>
}

const WORK_FIELDS = "id,title,cited_by_count,publication_year,authorships"
const workId = (work: OpenAlexWork) => work.id.split("/").pop()!

async function searchTitle(title: string): Promise<OpenAlexWork[]> {
  // Commas, colons and pipes are filter syntax in OpenAlex, upper-case OR/AND/NOT are operators.
  const words = title.replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim().toLowerCase()
  if (words.length < 12) return []
  const data = await openAlex<{ results?: OpenAlexWork[] }>("", {
    filter: `title.search:${words}`, "per-page": "25", select: WORK_FIELDS,
  })
  return data?.results ?? []
}

function surnames(work: OpenAlexWork): Set<string> {
  return new Set((work.authorships ?? []).flatMap(({ author }) =>
    normalizeTitle(author?.display_name ?? "").split(" ").pop() || []))
}

/** Another version of the same paper: same title, mostly the same authors, a few years apart at most. */
export function isSameWork(a: OpenAlexWork, b: OpenAlexWork): boolean {
  if (!a.title || !b.title || titleKey(a.title) !== titleKey(b.title)) return false
  if (a.publication_year && b.publication_year && Math.abs(a.publication_year - b.publication_year) > 5) return false
  const [first, second] = [surnames(a), surnames(b)]
  const shared = [...first].filter((name) => second.has(name)).length
  return shared > 0 && shared >= Math.max(first.size, second.size) / 2
}

/** The papers citing any version of this work. */
async function countAllVersions(work: OpenAlexWork | null): Promise<Citation | null> {
  if (!work || typeof work.cited_by_count !== "number") return null
  try {
    const others = (await searchTitle(work.title ?? "")).filter((w) => w.id !== work.id && isSameWork(work, w))
    const versions = [work, ...others].slice(0, MAX_VERSIONS)
    const ids = versions.map(workId)
    const citing = others.length > 0
      ? await openAlex<{ meta?: { count?: number } }>("", { filter: `cites:${ids.join("|")}`, "per-page": "1", select: "id" })
      : null
    return {
      count: Math.max(citing?.meta?.count ?? 0, ...versions.map((w) => w.cited_by_count ?? 0)),
      source: `openalex-works:${ids.join("+")}`,
    }
  } catch (err) {
    // List queries can run out of budget while single records still work.
    console.warn("Looking up other versions failed:", String(err))
    return { count: work.cited_by_count, source: `openalex:${workId(work)}` }
  }
}

const openAlexRecord = (path: string) => openAlex<OpenAlexWork>(path, { select: WORK_FIELDS })

async function crossrefRecord(doi: string): Promise<Citation | null> {
  const res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
    headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000),
  })
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Crossref answered ${res.status}`)
  const data = await res.json() as { message?: { "is-referenced-by-count"?: number } }
  const count = data.message?.["is-referenced-by-count"]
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

/** The count for the pinned record, or for the record this article resolves to. */
export async function lookupCitation(article: CitedArticle): Promise<Citation | null> {
  const [, source, record] = article.citation_count_source?.match(PINNED) ?? []
  if (source?.startsWith("openalex")) return countAllVersions(await openAlexRecord(`/${record.split("+")[0]}`))
  if (source === "crossref") return crossrefRecord(record)

  const arxivId = extractArxivId(article.source_url)
  const doi = extractDoi(article.source_url) ?? (arxivId && `10.48550/arXiv.${arxivId}`)
  if (!doi) return countAllVersions(pickByTitle(await searchTitle(article.title), article.title, article.year))
  return await countAllVersions(await openAlexRecord(doiPath(doi))) ?? await crossrefRecord(doi)
}

/** True when the count is missing, comes from an unpinned or partial lookup, or is old. */
export function isCitationStale(article: CitedArticle, now = Date.now()): boolean {
  if (!article.citation_count_updated_at) return true
  const source = article.citation_count_source ?? ""
  if (article.citation_count !== null && (!PINNED.test(source) || VERSIONS_PENDING.test(source))) return true
  return now - Date.parse(article.citation_count_updated_at) > CITATION_MAX_AGE
}

/**
 * The value to store. Papers don't lose citations: a lower number for the same
 * paper is the index being rebuilt, so the known count is kept.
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

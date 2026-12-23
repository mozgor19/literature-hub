import { supabase } from "@/lib/supabase"
import { extractArxivId, extractDoi } from "@/lib/identifiers"
import { fetchReferences, type Reference, type ReferenceList } from "@/lib/references"
import type { Json } from "@/types/database"

/**
 * Reference lists are looked up once per article and stored for everyone.
 * Only a list compiled by an index may still improve, so that is asked for again after a while.
 */
export interface CitingArticle { id: string; source_url: string | null; citation_count_source: string | null }

const RETRY_INCOMPLETE = 30 * 24 * 60 * 60 * 1000

interface Stored { article_id: string; source_url: string | null; complete: boolean; fetched_at: string }

const isCurrent = (stored: Stored | null | undefined, article: CitingArticle) =>
  !!stored && stored.source_url === article.source_url &&
  (stored.complete || Date.now() - Date.parse(stored.fetched_at) < RETRY_INCOMPLETE)

/** What the paper can be looked up by; null without a DOI, an arXiv link or a known record. */
function identify(article: CitingArticle) {
  const arxivId = extractArxivId(article.source_url)
  const doi = extractDoi(article.source_url) ?? (arxivId ? `10.48550/arxiv.${arxivId}` : null)
  const workId = article.citation_count_source?.match(/^openalex(?:-works)?:(W\d+)/)?.[1] ?? null
  return doi || workId ? { doi, workId } : null
}

async function lookUp(article: CitingArticle, paper: NonNullable<ReturnType<typeof identify>>): Promise<ReferenceList> {
  const list = await fetchReferences(paper)
  // During an outage the list may be shorter than it should be: show it, but don't keep it.
  if (!list.failed) {
    const { error } = await supabase.from("article_references").upsert({
      article_id: article.id, source_url: article.source_url, complete: list.complete,
      items: list.references as unknown as Json, fetched_at: new Date().toISOString(),
    })
    if (error) console.error("Storing references failed:", error.message)
  }
  return list
}

/** The stored list, or a new lookup if there is none yet. Null when the paper can't be identified. */
export async function getReferences(article: CitingArticle): Promise<Pick<ReferenceList, "references" | "complete"> | null> {
  const { data, error } = await supabase.from("article_references").select("*").eq("article_id", article.id).maybeSingle()
  if (error) console.error("Reading stored references failed:", error.message)
  const stored = data && data.source_url === article.source_url
    ? { references: data.items as unknown as Reference[], complete: data.complete } : null
  if (stored && isCurrent(data, article)) return stored
  const paper = identify(article)
  if (!paper) return stored
  try {
    return await lookUp(article, paper)
  } catch (err) {
    if (stored) return stored
    throw err
  }
}

const MAX_PER_REQUEST = 12

/** Look up the lists that are not stored yet, one after the other; failures are retried on a later visit. */
export async function storeMissingReferences(articles: CitingArticle[]): Promise<void> {
  const known = articles.filter(identify)
  if (known.length === 0) return
  const { data, error } = await supabase.from("article_references")
    .select("article_id, source_url, complete, fetched_at").in("article_id", known.map((a) => a.id))
  if (error) return // the table is not there yet
  const stored = new Map(data.map((row) => [row.article_id, row]))
  for (const article of known.filter((a) => !isCurrent(stored.get(a.id), a)).slice(0, MAX_PER_REQUEST)) {
    try {
      await lookUp(article, identify(article)!)
    } catch (err) {
      console.error("Reference lookup failed:", String(err))
      return // the sources are struggling; don't pile on
    }
  }
}

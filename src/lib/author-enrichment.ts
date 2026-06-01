/**
 * Author identity enrichment.
 *
 * After an article's authors are upserted into the DB, call
 * `enrichAuthors` with the structured author data returned by the
 * metadata lookup (ORCID from Crossref, etc.).
 *
 * Enrichment is best-effort and non-blocking — a failure here must
 * never prevent the article from being saved.
 */

import { supabase } from "@/lib/supabase"
import type { AuthorDetail } from "@/lib/metadata-lookup"

export interface EnrichmentResult {
  enrichedCount: number
  unverifiedNames: string[]  // names for which no external profile was found
}

function normalizeAuthorName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function tokenSimilarity(a: string, b: string): number {
  const tokens = (name: string) => new Set(normalizeAuthorName(name).split(" ").filter(Boolean))
  const aTokens = tokens(a)
  const bTokens = tokens(b)
  if (aTokens.size === 0 || bTokens.size === 0) return 0

  let shared = 0
  for (const token of aTokens) {
    if (bTokens.has(token)) shared++
  }

  return (2 * shared) / (aTokens.size + bTokens.size)
}

function findMatchingDetail(authorName: string, details: AuthorDetail[]): AuthorDetail | null {
  const normalized = normalizeAuthorName(authorName)
  const exact = details.find((detail) => normalizeAuthorName(detail.name) === normalized)
  if (exact) return exact

  let best: { detail: AuthorDetail; score: number } | null = null
  for (const detail of details) {
    const score = tokenSimilarity(authorName, detail.name)
    if (!best || score > best.score) best = { detail, score }
  }

  return best && best.score >= 0.8 ? best.detail : null
}

function cleanOrcid(orcid: string | null | undefined): string | null {
  if (!orcid) return null
  const cleaned = orcid.replace(/^https?:\/\/orcid\.org\//i, "").trim()
  return /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/i.test(cleaned) ? cleaned.toUpperCase() : null
}

function cleanOpenAlexId(openAlexId: string | null | undefined): string | null {
  if (!openAlexId) return null
  const cleaned = openAlexId.replace(/^https?:\/\/openalex\.org\//i, "").trim()
  return /^A\d+$/.test(cleaned) ? cleaned : null
}

/**
 * Match upserted authors by name against the lookup's authorDetails,
 * then write ORCID (and optional OpenAlex) IDs to the authors table.
 *
 * @param authorIds - DB IDs of authors just upserted for this article
 * @param authorDetails - structured data from the metadata lookup
 */
export async function enrichAuthors(
  authorIds: string[],
  authorDetails: AuthorDetail[]
): Promise<EnrichmentResult> {
  if (!authorIds.length || !authorDetails.length) {
    return { enrichedCount: 0, unverifiedNames: [] }
  }

  const { data: authors } = await supabase
    .from("authors")
    .select("id, name, external_id")
    .in("id", authorIds)

  if (!authors?.length) return { enrichedCount: 0, unverifiedNames: [] }

  let enrichedCount = 0
  const unverifiedNames: string[] = []

  for (const author of authors) {
    // Already enriched — count but skip update
    if (author.external_id) { enrichedCount++; continue }

    const detail = findMatchingDetail(author.name, authorDetails)
    const orcid = cleanOrcid(detail?.orcid)
    const openAlexId = cleanOpenAlexId(detail?.openAlexId)

    if (orcid) {
      await supabase
        .from("authors")
        .update({
          external_id: orcid,
          external_source: "orcid",
          profile_url: `https://orcid.org/${orcid}`,
        })
        .eq("id", author.id)
        .is("external_id", null)   // don't overwrite if another request raced ahead
      enrichedCount++
    } else if (openAlexId) {
      await supabase
        .from("authors")
        .update({
          external_id: openAlexId,
          external_source: "openalex",
          profile_url: detail?.profileUrl ?? `https://openalex.org/${openAlexId}`,
        })
        .eq("id", author.id)
        .is("external_id", null)
      enrichedCount++
    } else {
      unverifiedNames.push(author.name)
    }
  }

  return { enrichedCount, unverifiedNames }
}

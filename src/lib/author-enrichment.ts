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

    // Case-insensitive name match
    const detail = authorDetails.find(
      (d) => d.name.toLowerCase() === author.name.toLowerCase()
    )

    if (detail?.orcid) {
      const orcid = detail.orcid.replace(/^https?:\/\/orcid\.org\//, "").trim()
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
    } else {
      unverifiedNames.push(author.name)
    }
  }

  return { enrichedCount, unverifiedNames }
}

import { extractArxivId, extractDoi } from "@/lib/identifiers"
import { titleKey } from "@/lib/similarity"

interface LibraryItem { id: string; title: string; source_url: string | null }

/** Shorter titles ("Covering codes") are too common to look for inside a citation text. */
const MIN_TITLE_IN_TEXT = 25

/** Finds the library article that a reference points to: by DOI, arXiv number or title. */
export function libraryMatcher(items: LibraryItem[]) {
  const byDoi = new Map<string, string>()
  const byTitle = new Map<string, string>()
  for (const { id, title, source_url } of items) {
    const doi = extractDoi(source_url)?.toLowerCase()
    const arxivId = extractArxivId(source_url)
    if (doi) byDoi.set(doi, id)
    if (arxivId) byDoi.set(`10.48550/arxiv.${arxivId.toLowerCase()}`, id)
    if (titleKey(title)) byTitle.set(titleKey(title), id)
  }

  return (ref: { title: string; doi: string | null }): string | null => {
    const known = (ref.doi && byDoi.get(ref.doi.toLowerCase())) || byTitle.get(titleKey(ref.title))
    if (known) return known
    // Some publishers deposit the whole citation as one text. The title has to stand between
    // punctuation marks there, so "Improved bounds on X" is not taken for the paper "X".
    const parts = ref.title.split(/[.,;:?!"“”()]+/).map(titleKey)
    for (let start = 0; start < parts.length; start++) {
      let text = ""
      for (const part of parts.slice(start)) {
        text += part
        const id = text.length >= MIN_TITLE_IN_TEXT && byTitle.get(text)
        if (id) return id
      }
    }
    return null
  }
}

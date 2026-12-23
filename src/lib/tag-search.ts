import { normalizeTitle } from "@/lib/similarity"

/** Fold case, Turkish letters and punctuation, so "ogrenme" finds "Öğrenme". */
function fold(text: string): string {
  return normalizeTitle(text.replace(/[-_/().,]/g, " "))
}

/**
 * Tags matching every typed word: exact name first, then names starting with
 * the query, then the rest; ties by usage. An empty query lists all by usage.
 */
export function searchTags<T extends { name: string; article_count: number }>(tags: T[], query: string): T[] {
  const wanted = fold(query)
  const words = wanted.split(" ").filter(Boolean)
  const rank = (name: string) => (!wanted ? 0 : name === wanted ? 0 : name.startsWith(wanted) ? 1 : 2)
  return tags
    .map((tag) => ({ tag, name: fold(tag.name) }))
    .filter(({ name }) => words.every((word) => name.includes(word)))
    .sort((a, b) =>
      rank(a.name) - rank(b.name) ||
      b.tag.article_count - a.tag.article_count ||
      a.tag.name.localeCompare(b.tag.name, "tr"))
    .map(({ tag }) => tag)
}

import type { Json } from "@/types/database"

interface Entry {
  actor_id: string
  article_id: string | null
  old_value: Json
  new_value: Json
  article: unknown
}

/** Reduce the entries about private articles and projects that `viewer` can't see, also of those deleted since. */
export function hideTitles<T extends Entry>(entries: T[], viewer: string, visible: Set<string>): T[] {
  const has = (value: Json, key: string) => !!value && typeof value === "object" && key in value
  const isRestricted = (value: Json) => (value as { restricted?: boolean } | null)?.restricted === true
  // Only what is listed here is passed on: addresses and ids can give an article away as well.
  const mask = (value: Json) => ({
    ...(has(value, "title") && { title: "Gizli makale" }),
    ...(has(value, "name") && { name: "Gizli proje" }),
  })

  return entries.map((entry) => {
    const hidden = entry.article_id
      ? !visible.has(entry.article_id)
      : entry.actor_id !== viewer && (isRestricted(entry.old_value) || isRestricted(entry.new_value))
    if (!hidden) return entry
    return { ...entry, article_id: null, article: null, old_value: mask(entry.old_value), new_value: mask(entry.new_value) }
  })
}

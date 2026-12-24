"use client"

import { useMemo } from "react"
import { useSearchParams } from "next/navigation"
import { parseFilters } from "@/lib/article-query"

export type FilterKey =
  | "q" | "field_id" | "tags" | "authors" | "orgs" | "year_min" | "year_max" | "read_status" | "visibility" | "space" | "sort" | "page"

/**
 * Write list filters to the URL without a server navigation: the page itself
 * does not depend on them, and `router.push` would wait for a round trip
 * before the list could even start loading.
 */
export function setFilters(changes: Partial<Record<FilterKey, string>>): void {
  const params = new URLSearchParams(window.location.search)
  if (!("page" in changes)) params.delete("page")
  for (const [key, value] of Object.entries(changes)) {
    if (value) params.set(key, value)
    else params.delete(key)
  }
  const query = params.toString()
  window.history.pushState(null, "", query ? `?${query}` : window.location.pathname)
}

export function clearFilters(): void {
  setFilters({ q: "", field_id: "", tags: "", authors: "", orgs: "", year_min: "", year_max: "", read_status: "", visibility: "", space: "" })
}

/** Add an ID to a comma-separated filter, or remove it when it is already there. */
export function toggleId(key: "tags" | "authors" | "orgs", id: string): void {
  const current = new URLSearchParams(window.location.search).get(key)?.split(",").filter(Boolean) ?? []
  const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id]
  setFilters({ [key]: next.join(",") })
}

export function useArticleFilters() {
  const searchParams = useSearchParams()
  return useMemo(() => parseFilters(new URLSearchParams(searchParams)), [searchParams])
}

"use client"

import { useQuery } from "@tanstack/react-query"
import { fetchJson } from "@/lib/fetch-json"
import type { TagWithCount } from "@/types/database"

/** Every tag with its article count; searching happens in the browser. */
export function useTags() {
  return useQuery<TagWithCount[]>({ queryKey: ["tags"], queryFn: () => fetchJson("/api/tags") })
}

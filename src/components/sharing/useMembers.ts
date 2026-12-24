"use client"

import { useQuery } from "@tanstack/react-query"
import { fetchJson } from "@/lib/fetch-json"
import type { SpaceRole, SpaceVisibility } from "@/types/database"

export interface Member { id: string; name: string }

export interface SpaceSummary {
  id: string
  name: string
  description: string | null
  visibility: SpaceVisibility
  /** Null for a public group the user does not belong to. */
  role: SpaceRole | null
  member_count: number
  article_count: number
  project_count: number
}

/** Everyone else who uses the app. */
export function useMembers() {
  return useQuery<Member[], Error>({ queryKey: ["users"], queryFn: () => fetchJson("/api/users") })
}

/** Fails until migration 019 is applied; sharing is hidden then. */
export function useSpaces() {
  return useQuery<SpaceSummary[], Error>({ queryKey: ["spaces"], queryFn: () => fetchJson("/api/spaces"), retry: false })
}

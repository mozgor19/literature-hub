"use client"

import { useQuery } from "@tanstack/react-query"
import { X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { fetchJson } from "@/lib/fetch-json"
import { buildFieldPath } from "@/lib/fields"
import type { FieldWithChildren } from "@/types/database"
import { useSpaces } from "@/components/sharing/useMembers"
import { useSelectedNames } from "./PeopleFilter"
import { clearFilters, setFilters, toggleId, useArticleFilters } from "./useArticleFilters"
import { useTags } from "./useTags"

const READ_STATUS: Record<string, string> = { unread: "Okunmadı", reading: "Okunuyor", read: "Okundu" }

/** What the list is filtered by, each removable with one click. */
export function ActiveFilters() {
  const f = useArticleFilters()
  const { data: fields = [] } = useQuery<FieldWithChildren[]>({
    queryKey: ["fields"],
    queryFn: () => fetchJson("/api/fields"),
  })
  const { data: tags = [] } = useTags()
  const { data: authors = [] } = useSelectedNames("authors", f.authors)
  const { data: orgs = [] } = useSelectedNames("organizations", f.orgs)

  const { data: spaces = [] } = useSpaces()

  const named = (key: "tags" | "authors" | "orgs", ids: string, items: Array<{ id: string; name: string }>) =>
    ids.split(",").filter(Boolean).map((id) => ({
      key: `${key}:${id}`,
      label: items.find((item) => item.id === id)?.name ?? "…",
      remove: () => toggleId(key, id),
    }))

  const chips = [
    ...(f.q ? [{ key: "q", label: `“${f.q}”`, remove: () => setFilters({ q: "" }) }] : []),
    ...(f.fieldId
      ? [{ key: "field", label: buildFieldPath(f.fieldId, fields) || "…", remove: () => setFilters({ field_id: "" }) }]
      : []),
    ...named("tags", f.tags, tags),
    ...named("authors", f.authors, authors),
    ...named("orgs", f.orgs, orgs),
    ...(f.yearMin || f.yearMax
      ? [{ key: "year", label: `Yıl: ${f.yearMin || "…"}–${f.yearMax || "…"}`, remove: () => setFilters({ year_min: "", year_max: "" }) }]
      : []),
    ...(f.readStatus
      ? [{ key: "read", label: READ_STATUS[f.readStatus] ?? f.readStatus, remove: () => setFilters({ read_status: "" }) }]
      : []),
    ...(f.visibility
      ? [{ key: "visibility", label: f.visibility === "restricted" ? "Gizli" : "Herkese açık", remove: () => setFilters({ visibility: "" }) }]
      : []),
    ...(f.space
      ? [{ key: "space", label: spaces.find((s) => s.id === f.space)?.name ?? "Grup", remove: () => setFilters({ space: "" }) }]
      : []),
  ]
  if (chips.length === 0) return null

  return (
    <div className="mb-3 flex flex-wrap items-center gap-1.5">
      {chips.map((chip) => (
        <Badge key={chip.key} variant="secondary" className="max-w-full gap-1 pr-1 text-xs">
          <span className="truncate">{chip.label}</span>
          <button
            type="button"
            aria-label={`${chip.label} filtresini kaldır`}
            className="rounded-full hover:opacity-70"
            onClick={chip.remove}
          >
            <X className="h-3 w-3" />
          </button>
        </Badge>
      ))}
      <button type="button" className="px-1 text-xs text-muted-foreground hover:text-foreground hover:underline" onClick={clearFilters}>
        Temizle
      </button>
    </div>
  )
}

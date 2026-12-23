"use client"

import { useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { fetchJson } from "@/lib/fetch-json"

export interface NamedCount { id: string; name: string; article_count: number }
type Kind = "authors" | "organizations"

/** Names of the selected authors or organizations. */
export function useSelectedNames(kind: Kind, ids: string) {
  return useQuery<NamedCount[]>({
    queryKey: [kind, "selected", ids],
    queryFn: () => fetchJson(`/api/${kind}?ids=${encodeURIComponent(ids)}`),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
  })
}

interface Props {
  kind: Kind
  label: string
  placeholder: string
  /** Shown when more than one is selected. */
  hint: string
  /** Comma-separated selected IDs. */
  value: string
  onToggle: (id: string) => void
}

/** Search-and-pick filter for authors and organizations. */
export function PeopleFilter({ kind, label, placeholder, hint, value, onToggle }: Props) {
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState(false)
  const selectedIds = value.split(",").filter(Boolean)
  const { data: selected = [] } = useSelectedNames(kind, value)
  const { data: suggestions = [] } = useQuery<NamedCount[]>({
    queryKey: [kind, "search", search.trim()],
    queryFn: () => fetchJson(`/api/${kind}?q=${encodeURIComponent(search.trim())}`),
    enabled: open,
    placeholderData: keepPreviousData,
  })
  const options = suggestions.filter((s) => !selectedIds.includes(s.id))

  const pick = (id: string) => {
    onToggle(id)
    setSearch("")
    setOpen(false)
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={`${kind}-search`}>{label}</Label>
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selectedIds.map((id) => {
            const name = selected.find((s) => s.id === id)?.name ?? "…"
            return (
              <Badge key={id} className="max-w-full gap-1 pr-1 text-xs">
                <span className="truncate">{name}</span>
                <button
                  type="button"
                  aria-label={`${name} filtresini kaldır`}
                  className="rounded-full hover:opacity-70"
                  onClick={() => onToggle(id)}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )
          })}
        </div>
      )}
      <div className="relative">
        <Input
          id={`${kind}-search`}
          placeholder={placeholder}
          value={search}
          autoComplete="off"
          className="text-sm"
          onChange={(e) => { setSearch(e.target.value); setOpen(true) }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false)
            if (e.key === "Enter" && search.trim() && options.length > 0) {
              e.preventDefault()
              pick(options[0].id)
            }
          }}
        />
        {open && options.length > 0 && (
          <ul className="absolute left-0 top-full z-50 mt-1 max-h-48 w-full overflow-y-auto rounded-md border bg-popover py-1 shadow-md">
            {options.map((option) => (
              <li
                key={option.id}
                onMouseDown={() => pick(option.id)}
                className="flex cursor-pointer items-center justify-between px-3 py-1.5 text-sm hover:bg-accent"
              >
                <span>{option.name}</span>
                <span className="ml-2 text-xs text-muted-foreground">{option.article_count}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {selectedIds.length > 1 && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

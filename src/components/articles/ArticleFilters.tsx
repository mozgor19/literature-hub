"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Search, X } from "lucide-react"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { DebouncedInput } from "@/components/ui/debounced-input"
import { FieldTreeFilter } from "@/components/fields/FieldTreeFilter"
import type { FieldWithChildren } from "@/types/database"
import { fetchJson } from "@/lib/fetch-json"
import { articlesQuery } from "@/lib/article-query"
import { PeopleFilter } from "./PeopleFilter"
import { TagFilter } from "./TagFilter"
import { clearFilters, setFilters, toggleId, useArticleFilters } from "./useArticleFilters"

const READ_STATUSES = [
  { value: "", label: "Tümü" },
  { value: "unread", label: "Okunmadı" },
  { value: "reading", label: "Okunuyor" },
  { value: "read", label: "Okundu" },
]

export function ArticleFilters() {
  const queryClient = useQueryClient()
  const f = useArticleFilters()
  const { data: fields = [] } = useQuery<FieldWithChildren[]>({
    queryKey: ["fields"],
    queryFn: () => fetchJson("/api/fields"),
  })

  const hasFilters = f.q || f.fieldId || f.tags || f.authors || f.orgs || f.yearMin || f.yearMax || f.readStatus

  return (
    <aside className="w-full md:w-64 md:shrink-0 space-y-4">
      {/* Search */}
      <div className="space-y-2">
        <Label>Arama</Label>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <DebouncedInput
            placeholder="Başlık, yazar, özet..."
            value={f.q}
            onCommit={(q) => setFilters({ q })}
            className="pl-8"
          />
          {f.q && (
            <button
              aria-label="Aramayı temizle"
              onClick={() => setFilters({ q: "" })}
              className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <Separator />

      {/* Field filter — collapsible tree; the list is fetched as soon as a name is pointed at */}
      <div className="space-y-2">
        <Label>Alan</Label>
        <FieldTreeFilter
          fields={fields}
          value={f.fieldId}
          onChange={(field_id) => setFilters({ field_id })}
          onHover={(fieldId) => queryClient.prefetchQuery(articlesQuery({ ...f, fieldId, page: 1 }))}
        />
      </div>

      <Separator />

      <TagFilter selectedIds={f.tags.split(",").filter(Boolean)} onToggle={(id) => toggleId("tags", id)} />

      <Separator />

      <PeopleFilter
        kind="authors"
        label="Yazarlar"
        placeholder="Yazar ara..."
        hint="Seçilen yazarların hepsinin yer aldığı makaleler"
        value={f.authors}
        onToggle={(id) => toggleId("authors", id)}
      />

      <Separator />

      <PeopleFilter
        kind="organizations"
        label="Kurum / Şirket"
        placeholder="Kurum ara..."
        hint="Seçilen kurumların hepsinin yer aldığı makaleler"
        value={f.orgs}
        onToggle={(id) => toggleId("orgs", id)}
      />

      <Separator />

      {/* Year range */}
      <div className="space-y-2">
        <Label>Yıl Aralığı</Label>
        <div className="flex gap-2 items-center">
          <DebouncedInput
            type="number"
            placeholder="1990"
            aria-label="En erken yıl"
            value={f.yearMin}
            onCommit={(year_min) => setFilters({ year_min })}
            className="w-24"
            min={1900}
            max={2100}
          />
          <span className="text-muted-foreground text-sm">–</span>
          <DebouncedInput
            type="number"
            placeholder="2025"
            aria-label="En geç yıl"
            value={f.yearMax}
            onCommit={(year_max) => setFilters({ year_max })}
            className="w-24"
            min={1900}
            max={2100}
          />
        </div>
      </div>

      <Separator />

      {/* Read status filter */}
      <div className="space-y-2">
        <Label>Okuma Durumu</Label>
        <div className="flex flex-wrap gap-1.5">
          {READ_STATUSES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={f.readStatus === value}
              onClick={() => setFilters({ read_status: value })}
            >
              <Badge
                variant={f.readStatus === value ? "default" : "outline"}
                className="cursor-pointer text-xs hover:opacity-80 transition-opacity"
              >
                {label}
              </Badge>
            </button>
          ))}
        </div>
      </div>

      {/* Clear filters */}
      {hasFilters && (
        <>
          <Separator />
          <Button variant="outline" size="sm" className="w-full" onClick={clearFilters}>
            <X className="h-4 w-4 mr-2" />
            Filtreleri Temizle
          </Button>
        </>
      )}
    </aside>
  )
}

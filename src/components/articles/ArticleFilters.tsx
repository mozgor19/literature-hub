"use client"

import { useCallback, useState } from "react"
import { useRouter, useSearchParams, usePathname } from "next/navigation"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Search, X } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { DebouncedInput } from "@/components/ui/debounced-input"
import { FieldTreeFilter } from "@/components/fields/FieldTreeFilter"
import type { FieldWithChildren, AuthorWithCount, OrgWithCount } from "@/types/database"
import { fetchJson } from "@/lib/fetch-json"

export function ArticleFilters() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const q = searchParams.get("q") ?? ""
  const fieldId = searchParams.get("field_id") ?? ""
  const tagsParam = searchParams.get("tags") ?? ""
  const authorsParam = searchParams.get("authors") ?? ""
  const orgsParam = searchParams.get("orgs") ?? ""
  const yearMin = searchParams.get("year_min") ?? ""
  const yearMax = searchParams.get("year_max") ?? ""
  const readStatus = searchParams.get("read_status") ?? ""

  const selectedTagIds = tagsParam ? tagsParam.split(",").filter(Boolean) : []
  const selectedAuthorIds = authorsParam ? authorsParam.split(",").filter(Boolean) : []
  const selectedOrgIds = orgsParam ? orgsParam.split(",").filter(Boolean) : []

  const [authorSearch, setAuthorSearch] = useState("")
  const [showAuthorSuggestions, setShowAuthorSuggestions] = useState(false)
  const [orgSearch, setOrgSearch] = useState("")
  const [showOrgSuggestions, setShowOrgSuggestions] = useState(false)

  const { data: fields = [] } = useQuery<FieldWithChildren[]>({
    queryKey: ["fields"],
    queryFn: () => fetchJson("/api/fields"),
  })

  const { data: allTags = [] } = useQuery<Array<{ id: string; name: string }>>({
    queryKey: ["tags", "all"],
    queryFn: () => fetchJson("/api/tags"),
  })

  const { data: authorSuggestions = [] } = useQuery<AuthorWithCount[]>({
    queryKey: ["authors", authorSearch],
    queryFn: () => fetchJson(`/api/authors?q=${encodeURIComponent(authorSearch)}`),
    enabled: authorSearch.length > 0,
  })

  // Names of the selected authors, for display
  const { data: selectedAuthors = [] } = useQuery<AuthorWithCount[]>({
    queryKey: ["authors-selected", authorsParam],
    queryFn: () => fetchJson(`/api/authors?ids=${encodeURIComponent(authorsParam)}`),
    enabled: selectedAuthorIds.length > 0,
    placeholderData: keepPreviousData,
  })

  const { data: orgSuggestions = [] } = useQuery<OrgWithCount[]>({
    queryKey: ["orgs", orgSearch],
    queryFn: () => fetchJson(`/api/organizations?q=${encodeURIComponent(orgSearch)}`),
    enabled: orgSearch.length > 0,
  })

  const { data: selectedOrgs = [] } = useQuery<OrgWithCount[]>({
    queryKey: ["orgs-selected", orgsParam],
    queryFn: () => fetchJson(`/api/organizations?ids=${encodeURIComponent(orgsParam)}`),
    enabled: selectedOrgIds.length > 0,
    placeholderData: keepPreviousData,
  })

  const updateParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString())
      if (value) params.set(key, value)
      else params.delete(key)
      params.delete("page")
      router.push(`${pathname}?${params.toString()}`)
    },
    [router, pathname, searchParams]
  )

  const toggleTag = (tagId: string) => {
    const current = new Set(selectedTagIds)
    if (current.has(tagId)) {
      current.delete(tagId)
    } else {
      current.add(tagId)
    }
    updateParam("tags", [...current].join(","))
  }

  const addAuthor = (authorId: string) => {
    if (!selectedAuthorIds.includes(authorId)) {
      updateParam("authors", [...selectedAuthorIds, authorId].join(","))
    }
    setAuthorSearch("")
    setShowAuthorSuggestions(false)
  }

  const removeAuthor = (authorId: string) => {
    updateParam("authors", selectedAuthorIds.filter((id) => id !== authorId).join(","))
  }

  const addOrg = (orgId: string) => {
    if (!selectedOrgIds.includes(orgId)) {
      updateParam("orgs", [...selectedOrgIds, orgId].join(","))
    }
    setOrgSearch("")
    setShowOrgSuggestions(false)
  }

  const removeOrg = (orgId: string) => {
    updateParam("orgs", selectedOrgIds.filter((id) => id !== orgId).join(","))
  }

  const clearAll = () => router.push(pathname)

  const hasFilters = q || fieldId || tagsParam || authorsParam || orgsParam || yearMin || yearMax || readStatus

  return (
    <aside className="w-full md:w-64 md:shrink-0 space-y-4">
      {/* Search */}
      <div className="space-y-2">
        <Label>Arama</Label>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <DebouncedInput
            placeholder="Başlık, yazar, özet..."
            value={q}
            onCommit={(v) => updateParam("q", v)}
            className="pl-8"
          />
          {q && (
            <button
              onClick={() => updateParam("q", "")}
              className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <Separator />

      {/* Field filter — collapsible tree */}
      <div className="space-y-2">
        <Label>Alan</Label>
        <FieldTreeFilter fields={fields} value={fieldId} onChange={(id) => updateParam("field_id", id)} />
      </div>

      <Separator />

      {/* Author filter — multi-select, AND semantics (same as tags) */}
      <div className="space-y-2">
        <Label>Yazarlar</Label>
        <p className="text-xs text-muted-foreground -mt-1">
          Birden fazla seçilirse AND filtresi uygulanır
        </p>
        {/* Selected author badges */}
        {selectedAuthorIds.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {selectedAuthorIds.map((id) => {
              const found = selectedAuthors.find((a) => a.id === id)
              return (
                <Badge key={id} variant="default" className="gap-1 pr-1 text-xs">
                  {found?.name ?? id.slice(0, 8)}
                  <button
                    type="button"
                    onClick={() => removeAuthor(id)}
                    className="rounded-full hover:opacity-70"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              )
            })}
          </div>
        )}
        {/* Author search */}
        <div className="relative">
          <Input
            placeholder="Yazar ara..."
            value={authorSearch}
            onChange={(e) => { setAuthorSearch(e.target.value); setShowAuthorSuggestions(true) }}
            onFocus={() => setShowAuthorSuggestions(true)}
            onBlur={() => setTimeout(() => setShowAuthorSuggestions(false), 150)}
            className="text-sm"
          />
          {showAuthorSuggestions && authorSearch && authorSuggestions.length > 0 && (
            <div className="absolute left-0 top-full z-50 mt-1 w-full rounded-md border bg-popover shadow-md">
              <ul className="py-1 max-h-48 overflow-y-auto">
                {authorSuggestions
                  .filter((a) => !selectedAuthorIds.includes(a.id))
                  .map((a) => (
                    <li
                      key={a.id}
                      onMouseDown={() => addAuthor(a.id)}
                      className="flex items-center justify-between cursor-pointer px-3 py-1.5 text-sm hover:bg-accent"
                    >
                      <span>{a.name}</span>
                      <span className="text-xs text-muted-foreground ml-2">{a.article_count}</span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <Separator />

      {/* Organization filter — AND semantics */}
      <div className="space-y-2">
        <Label>Kurum / Şirket</Label>
        <p className="text-xs text-muted-foreground -mt-1">
          Birden fazla seçilirse AND filtresi uygulanır
        </p>
        {selectedOrgIds.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {selectedOrgIds.map((id) => {
              const found = selectedOrgs.find((o) => o.id === id)
              return (
                <Badge key={id} variant="default" className="gap-1 pr-1 text-xs">
                  {found?.name ?? id.slice(0, 8)}
                  <button type="button" onClick={() => removeOrg(id)} className="rounded-full hover:opacity-70">
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              )
            })}
          </div>
        )}
        <div className="relative">
          <Input
            placeholder="Kurum ara..."
            value={orgSearch}
            onChange={(e) => { setOrgSearch(e.target.value); setShowOrgSuggestions(true) }}
            onFocus={() => setShowOrgSuggestions(true)}
            onBlur={() => setTimeout(() => setShowOrgSuggestions(false), 150)}
            className="text-sm"
          />
          {showOrgSuggestions && orgSearch && orgSuggestions.length > 0 && (
            <div className="absolute left-0 top-full z-50 mt-1 w-full rounded-md border bg-popover shadow-md">
              <ul className="py-1 max-h-48 overflow-y-auto">
                {orgSuggestions
                  .filter((o) => !selectedOrgIds.includes(o.id))
                  .map((o) => (
                    <li
                      key={o.id}
                      onMouseDown={() => addOrg(o.id)}
                      className="flex items-center justify-between cursor-pointer px-3 py-1.5 text-sm hover:bg-accent"
                    >
                      <span>{o.name}</span>
                      <span className="text-xs text-muted-foreground ml-2">{o.article_count}</span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <Separator />

      {/* Year range */}
      <div className="space-y-2">
        <Label>Yıl Aralığı</Label>
        <div className="flex gap-2 items-center">
          <DebouncedInput
            type="number"
            placeholder="1990"
            value={yearMin}
            onCommit={(v) => updateParam("year_min", v)}
            className="w-24"
            min={1900}
            max={2100}
          />
          <span className="text-muted-foreground text-sm">–</span>
          <DebouncedInput
            type="number"
            placeholder="2025"
            value={yearMax}
            onCommit={(v) => updateParam("year_max", v)}
            className="w-24"
            min={1900}
            max={2100}
          />
        </div>
      </div>

      <Separator />

      {/* Tags */}
      <div className="space-y-2">
        <Label>Etiketler</Label>
        <div className="flex flex-wrap gap-1.5">
          {allTags.map((tag) => {
            const selected = selectedTagIds.includes(tag.id)
            return (
              <button key={tag.id} type="button" onClick={() => toggleTag(tag.id)}>
                <Badge
                  variant={selected ? "default" : "outline"}
                  className="cursor-pointer text-xs hover:opacity-80 transition-opacity"
                >
                  {tag.name}
                </Badge>
              </button>
            )
          })}
          {allTags.length === 0 && (
            <p className="text-xs text-muted-foreground">Henüz etiket yok</p>
          )}
        </div>
        {selectedTagIds.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {selectedTagIds.length} etiket seçili (VE filtresi)
          </p>
        )}
      </div>

      <Separator />

      {/* Read status filter */}
      <div className="space-y-2">
        <Label>Okuma Durumu</Label>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { value: "", label: "Tümü" },
              { value: "unread", label: "Okunmadı" },
              { value: "reading", label: "Okunuyor" },
              { value: "read", label: "Okundu" },
            ] as const
          ).map(({ value, label }) => (
            <button key={value} type="button" onClick={() => updateParam("read_status", value)}>
              <Badge
                variant={readStatus === value ? "default" : "outline"}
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
          <Button variant="outline" size="sm" className="w-full" onClick={clearAll}>
            <X className="h-4 w-4 mr-2" />
            Filtreleri Temizle
          </Button>
        </>
      )}
    </aside>
  )
}

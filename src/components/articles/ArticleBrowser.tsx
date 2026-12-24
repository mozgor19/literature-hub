"use client"

import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { SlidersHorizontal, X, BookMarked, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { ArticleFilters } from "./ArticleFilters"
import { ArticleTable } from "./ArticleTable"
import { BibtexDialog } from "@/components/bibtex/BibtexDialog"
import { articlesToBibtex, type ArticleForBibtex } from "@/lib/bibtex"
import { articlesQuery, filterParams, instantArticles } from "@/lib/article-query"
import { cn } from "@/lib/utils"
import { ActiveFilters } from "./ActiveFilters"
import { rememberList } from "./BackToListLink"
import { setFilters, toggleId, useArticleFilters } from "./useArticleFilters"

export function ArticleBrowser() {
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [exportingBibtex, setExportingBibtex] = useState(false)
  const [bibtexDialog, setBibtexDialog] = useState<{ bibtex: string; filename: string } | null>(null)
  const queryClient = useQueryClient()
  const filters = useArticleFilters()
  const { fieldId, tags, authors, orgs, yearMin, yearMax, q, readStatus, visibility, space, sort, page } = filters

  // Shown until the server answers: the filtered list when it can be computed
  // from what is loaded, otherwise the previous list, dimmed.
  const instant = instantArticles(queryClient, filters)
  const { data, isLoading, isError, isPlaceholderData, refetch } = useQuery({
    ...articlesQuery(filters),
    placeholderData: (previous) => instant ?? previous,
  })
  const outdated = isPlaceholderData && !instant

  useEffect(() => rememberList(), [filters])

  const handleBibtexExport = async () => {
    setExportingBibtex(true)
    try {
      const all: ArticleForBibtex[] = []
      let p = 1
      while (true) {
        const params = filterParams({ ...filters, page: p++ })
        params.set("limit", "100")
        const res = await fetch(`/api/articles?${params}`)
        if (!res.ok) throw new Error("Makaleler yüklenemedi")
        const d = await res.json() as { articles: ArticleForBibtex[]; total: number }
        all.push(...d.articles)
        if (all.length >= d.total || all.length >= 1000) break
      }
      setBibtexDialog({ bibtex: articlesToBibtex(all), filename: "makaleler.bib" })
    } catch {
      toast.error("BibTeX oluşturulamadı")
    } finally {
      setExportingBibtex(false)
    }
  }

  const hasFilters = !!(fieldId || tags || authors || orgs || yearMin || yearMax || q || readStatus || visibility || space)
  const readStatusCounts = data?.read_status_counts

  return (
    <div>
      {/* Mobile filter toggle */}
      <div className="md:hidden mb-3">
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          onClick={() => setFiltersOpen((v) => !v)}
        >
          {filtersOpen ? <X className="h-4 w-4" /> : <SlidersHorizontal className="h-4 w-4" />}
          {filtersOpen ? "Filtreleri Kapat" : "Filtrele"}
          {hasFilters && !filtersOpen && (
            <span className="h-2 w-2 rounded-full bg-primary" />
          )}
        </Button>
      </div>

      <div className="flex flex-col md:flex-row gap-4 md:gap-6">
        {/* Filters: always visible on md+, toggled on mobile */}
        <div className={filtersOpen ? "block md:block" : "hidden md:block"}>
          <ArticleFilters />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between mb-2">
            {readStatusCounts && (
              <p className="text-xs text-muted-foreground">
                Okuma durumum: {readStatusCounts.unread} okunmadı · {readStatusCounts.reading} okunuyor · {readStatusCounts.read} okundu
              </p>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handleBibtexExport}
              disabled={exportingBibtex || !data || data.total === 0}
            >
              {exportingBibtex ? (
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
              ) : (
                <BookMarked className="h-4 w-4" />
              )}
              BibTeX Dışa Aktar
            </Button>
          </div>
          <ActiveFilters />
          {isError && !data ? (
            <div className="flex flex-col items-center gap-3 py-20 text-muted-foreground">
              <p className="text-sm">Makaleler yüklenemedi</p>
              <Button variant="outline" size="sm" onClick={() => refetch()}>Tekrar dene</Button>
            </div>
          ) : (
            <div className={cn("transition-opacity", outdated && "opacity-50")} aria-busy={outdated}>
              <ArticleTable
                articles={data?.articles ?? []}
                isLoading={isLoading}
                total={data?.total ?? 0}
                page={page}
                limit={data?.limit ?? 25}
                onPageChange={(next) => setFilters({ page: String(next) })}
                sort={sort}
                onSortChange={(next) => setFilters({ sort: next === "added_at_desc" ? "" : next })}
                filtered={hasFilters}
                onTagClick={(id) => toggleId("tags", id)}
              />
            </div>
          )}
        </div>
      </div>

      {bibtexDialog && (
        <BibtexDialog
          bibtex={bibtexDialog.bibtex}
          filename={bibtexDialog.filename}
          open={true}
          onOpenChange={(open) => !open && setBibtexDialog(null)}
        />
      )}
    </div>
  )
}

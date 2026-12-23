"use client"

import Link from "next/link"
import { useInfiniteQuery } from "@tanstack/react-query"
import { FileText, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { fetchJson } from "@/lib/fetch-json"
import type { ArticleWithRelations } from "@/types/database"

const PAGE_SIZE = 50

/** Articles directly inside a field, loaded when its row is opened. */
export function FieldArticles({ fieldId, depth, hasChildren }: {
  fieldId: string
  depth: number
  hasChildren: boolean
}) {
  const { data, isLoading, isError, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ["articles", "field-direct", fieldId],
    queryFn: ({ pageParam }) => fetchJson<{ articles: ArticleWithRelations[]; total: number }>(
      `/api/articles?field_id=${fieldId}&direct=1&limit=${PAGE_SIZE}&page=${pageParam}`
    ),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (pages.length * PAGE_SIZE < last.total ? pages.length + 1 : undefined),
  })

  const style = { paddingLeft: `${40 + depth * 20}px` }
  if (isLoading) {
    return (
      <p className="flex items-center gap-2 px-4 py-2 text-xs text-muted-foreground" style={style}>
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Makaleler yükleniyor…
      </p>
    )
  }
  if (isError) {
    return (
      <p className="px-4 py-2 text-xs text-muted-foreground" style={style}>
        Makaleler yüklenemedi.{" "}
        <button type="button" className="text-primary hover:underline" onClick={() => refetch()}>Tekrar dene</button>
      </p>
    )
  }

  const articles = data?.pages.flatMap((p) => p.articles) ?? []
  if (articles.length === 0) {
    return hasChildren ? null : (
      <p className="px-4 py-2 text-xs text-muted-foreground" style={style}>Bu alanda makale yok</p>
    )
  }
  return (
    <ul>
      {articles.map((article) => (
        <li key={article.id}>
          <Link
            href={`/articles/${article.id}`}
            className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-accent/30 transition-colors"
            style={style}
          >
            <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <span className="truncate flex-1">{article.title}</span>
            {article.year && <span className="text-xs text-muted-foreground shrink-0">{article.year}</span>}
          </Link>
        </li>
      ))}
      {hasNextPage && (
        <li style={style}>
          <Button variant="ghost" size="sm" disabled={isFetchingNextPage} onClick={() => fetchNextPage()}>
            {isFetchingNextPage && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Daha fazla makale göster
          </Button>
        </li>
      )}
    </ul>
  )
}

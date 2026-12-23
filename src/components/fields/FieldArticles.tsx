"use client"

import { useState } from "react"
import Link from "next/link"
import { FileText, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import type { FieldArticle } from "@/types/database"

const PAGE_SIZE = 50

/** Articles directly inside a field; the page has already loaded all of them. */
export function FieldArticles({ articles, state, onRetry, depth, hasChildren }: {
  articles: FieldArticle[]
  state: "loading" | "error" | "ready"
  onRetry: () => void
  depth: number
  hasChildren: boolean
}) {
  const [shown, setShown] = useState(PAGE_SIZE)
  const style = { paddingLeft: `${40 + depth * 20}px` }

  if (state === "loading") {
    return (
      <p className="flex items-center gap-2 px-4 py-2 text-xs text-muted-foreground" style={style}>
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Makaleler yükleniyor…
      </p>
    )
  }
  if (state === "error") {
    return (
      <p className="px-4 py-2 text-xs text-muted-foreground" style={style}>
        Makaleler yüklenemedi.{" "}
        <button type="button" className="text-primary hover:underline" onClick={onRetry}>Tekrar dene</button>
      </p>
    )
  }
  if (articles.length === 0) {
    return hasChildren ? null : (
      <p className="px-4 py-2 text-xs text-muted-foreground" style={style}>Bu alanda makale yok</p>
    )
  }
  return (
    <ul>
      {articles.slice(0, shown).map((article) => (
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
      {articles.length > shown && (
        <li style={style}>
          <Button variant="ghost" size="sm" onClick={() => setShown((n) => n + PAGE_SIZE)}>
            Daha fazla makale göster
          </Button>
        </li>
      )}
    </ul>
  )
}

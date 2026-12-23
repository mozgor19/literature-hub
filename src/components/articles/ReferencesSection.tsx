"use client"

import { useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { Library, ListTree, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { fetchJson } from "@/lib/fetch-json"
import type { Reference } from "@/lib/references"

type LibraryReference = Reference & { article_id: string | null }

const LINK = "hover:underline hover:text-primary transition-colors"

/** The article's reference list, fetched on demand; each entry links to its source. */
export function ReferencesSection({ articleId }: { articleId: string }) {
  const [open, setOpen] = useState(false)
  const { data, isFetching, error, refetch } = useQuery<{ references: LibraryReference[]; complete: boolean }, Error>({
    queryKey: ["references", articleId],
    queryFn: () => fetchJson(`/api/articles/${articleId}/references`),
    enabled: open,
    staleTime: Infinity,
    retry: false,
  })
  const references = data?.references ?? []

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Referanslar{references.length > 0 && ` (${references.length})`}
        </h2>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setOpen((v) => !v)}>
          {isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ListTree className="h-3.5 w-3.5" />}
          {open ? "Gizle" : "Referansları göster"}
        </Button>
      </div>
      {open && !isFetching && error && (
        <p className="text-sm text-muted-foreground">
          {error.message}{" · "}
          <button type="button" className="text-primary hover:underline" onClick={() => refetch()}>Tekrar dene</button>
        </p>
      )}
      {open && !isFetching && !error && references.length === 0 && (
        <p className="text-sm text-muted-foreground">Bu makale için yayımlanmış bir referans listesi bulunamadı.</p>
      )}
      {open && references.length > 0 && !data?.complete && (
        <p className="text-xs text-muted-foreground">
          Yayıncının kendi listesi bulunamadı; bu liste akademik dizinlerden derlendi, bazı kaynaklar eksik olabilir.
        </p>
      )}
      {open && references.length > 0 && (
        <ol className="list-decimal space-y-2 pl-6 text-sm marker:text-muted-foreground">
          {references.map((ref, i) => (
            <li key={i}>
              {ref.article_id ? (
                <Link href={`/articles/${ref.article_id}`} className={LINK}>{ref.title}</Link>
              ) : (
                <a
                  href={ref.url ?? `https://scholar.google.com/scholar?q=${encodeURIComponent(ref.title)}`}
                  target="_blank" rel="noopener noreferrer" className={LINK}
                >
                  {ref.title}
                </a>
              )}
              {ref.article_id && (
                <Badge variant="secondary" className="ml-2 gap-1 text-xs">
                  <Library className="h-3 w-3" />
                  Havuzda
                </Badge>
              )}
              {(ref.authors || ref.year) && (
                <p className="text-xs text-muted-foreground">
                  {[ref.authors, ref.year].filter(Boolean).join(" · ")}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

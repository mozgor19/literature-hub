"use client"

import { useState } from "react"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, Loader2, Plus } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { DebouncedInput } from "@/components/ui/debounced-input"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { fetchJson, sendJson } from "@/lib/fetch-json"

interface Result { id: string; title: string; detail: string }

const KINDS = {
  articles: {
    title: "Makale Ekle", placeholder: "Başlık, yazar veya özet ara…", idField: "article_id",
    search: async (q: string): Promise<Result[]> => {
      const data = await fetchJson<{ articles: Array<{ id: string; title: string; authors: string; year: number | null }> }>(
        `/api/articles?limit=20&q=${encodeURIComponent(q)}`
      )
      return data.articles.map((a) => ({ id: a.id, title: a.title, detail: [a.authors, a.year].filter(Boolean).join(" · ") }))
    },
  },
  patents: {
    title: "Patent Ekle", placeholder: "Başlık, numara veya buluşçu ara…", idField: "patent_id",
    search: async (q: string): Promise<Result[]> => {
      const data = await fetchJson<Array<{ id: string; title: string; patent_number: string | null; inventors: string | null }>>(
        `/api/patents?q=${encodeURIComponent(q)}`
      )
      return data.map((p) => ({ id: p.id, title: p.title, detail: [p.patent_number, p.inventors].filter(Boolean).join(" · ") }))
    },
  },
}

interface Props {
  kind: keyof typeof KINDS
  /** What the items are attached to: a project or a group. */
  owner: { type: "projects" | "spaces"; id: string }
  attachedIds: Set<string>
  onClose: () => void
}

const OWNERS = {
  projects: { to: "projeye", key: "project" },
  spaces: { to: "gruba", key: "space" },
}

/** Search the whole library and attach items to a project or group with one click. */
export function AttachDialog({ kind, owner, attachedIds, onClose }: Props) {
  const config = KINDS[kind]
  const queryClient = useQueryClient()
  const [q, setQ] = useState("")
  const [adding, setAdding] = useState<string | null>(null)
  const { data: results = [], isFetching, error } = useQuery<Result[], Error>({
    queryKey: [kind, "attach-search", q],
    queryFn: () => config.search(q),
    // The list must not vanish between pressing and releasing the mouse on a result.
    placeholderData: keepPreviousData,
  })

  const attach = async (id: string) => {
    setAdding(id)
    try {
      await sendJson(`/api/${owner.type}/${owner.id}/${kind}`, "POST", { [config.idField]: id })
      await Promise.all([[OWNERS[owner.type].key, owner.id], [owner.type]].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Eklenemedi")
    } finally {
      setAdding(null)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{config.title}</DialogTitle>
          <DialogDescription>Havuzda arayın, tek tıkla {OWNERS[owner.type].to} bağlayın.</DialogDescription>
        </DialogHeader>
        <DebouncedInput autoFocus value={q} onCommit={(v) => setQ(v.trim())} placeholder={config.placeholder} aria-label={config.placeholder} />
        <ul className="max-h-80 overflow-y-auto rounded-md border divide-y">
          {results.map((r) => (
            <li key={r.id} className="flex items-center gap-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{r.title}</p>
                <p className="text-xs text-muted-foreground truncate">{r.detail}</p>
              </div>
              {attachedIds.has(r.id) ? (
                <span className="flex items-center gap-1 text-xs text-muted-foreground shrink-0"><Check className="h-3.5 w-3.5" />Ekli</span>
              ) : (
                <Button size="sm" variant="outline" disabled={adding !== null} onClick={() => attach(r.id)}>
                  {adding === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                  Ekle
                </Button>
              )}
            </li>
          ))}
          {results.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              {error ? error.message : isFetching ? "Aranıyor…" : "Sonuç bulunamadı"}
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

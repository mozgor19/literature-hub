"use client"

import { useDeferredValue, useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Download, ExternalLink, Loader2, NotebookPen } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { RichText } from "@/components/ui/rich-text"
import { SectionCard } from "@/components/ui/section-card"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { fetchJson, sendJson } from "@/lib/fetch-json"
import { noteToTex } from "@/lib/tex"
import { formatDate } from "@/lib/utils"

interface Note { body: string; is_public: boolean; updated_at: string }
interface NotesData {
  mine: Note | null
  shared: Array<{ user_id: string; author: string; body: string; updated_at: string }>
}
interface ArticleInfo { id: string; title: string; authors: string; source_url: string | null }

/** Personal Markdown + LaTeX note of the article, plus notes shared by others. */
export function NotesSection({ article }: { article: ArticleInfo }) {
  const { data, isLoading, error } = useQuery<NotesData, Error>({
    queryKey: ["notes", article.id],
    queryFn: () => fetchJson(`/api/articles/${article.id}/notes`),
    refetchOnWindowFocus: false,
  })

  return (
    <SectionCard icon={NotebookPen} title="Notum" note="paylaşmadıkça yalnızca siz görürsünüz">
      {isLoading ? <Skeleton className="h-32 w-full" />
        : error ? <p className="text-sm text-muted-foreground">{error.message}</p>
        : <NoteEditor article={article} initial={data?.mine ?? null} />}

      {data && data.shared.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-medium">Paylaşılan notlar</h3>
          {data.shared.map((note) => (
            <div key={note.user_id} className="rounded-lg border bg-card p-3 space-y-2">
              <p className="text-xs text-muted-foreground">{note.author} · {formatDate(note.updated_at)}</p>
              <RichText text={note.body} />
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  )
}

function NoteEditor({ article, initial }: { article: ArticleInfo; initial: Note | null }) {
  const queryClient = useQueryClient()
  const [body, setBody] = useState(initial?.body ?? "")
  const [isPublic, setIsPublic] = useState(initial?.is_public ?? false)
  const [saved, setSaved] = useState({ body, isPublic })
  const [saving, setSaving] = useState(false)
  const preview = useDeferredValue(body) // keeps typing smooth while rendering math
  const dirty = body !== saved.body || isPublic !== saved.isPublic

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  const save = async () => {
    setSaving(true)
    try {
      await sendJson(`/api/articles/${article.id}/notes`, "PUT", { body, is_public: isPublic })
      setSaved({ body, isPublic })
      toast.success(isPublic ? "Not kaydedildi ve paylaşıldı" : "Not kaydedildi")
      queryClient.setQueryData<NotesData>(["notes", article.id], (old) => old && {
        ...old, mine: { body, is_public: isPublic, updated_at: new Date().toISOString() },
      })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Not kaydedilemedi")
    } finally {
      setSaving(false)
    }
  }

  const tex = () => noteToTex({ title: article.title, authors: article.authors, sourceUrl: article.source_url, body })

  const download = () => {
    const url = URL.createObjectURL(new Blob([tex()], { type: "application/x-tex" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `${article.title.slice(0, 60).replace(/[^\p{L}\p{N}]+/gu, "_")}.tex`
    link.click()
    URL.revokeObjectURL(url)
  }

  // Overleaf's documented way to open a snippet: a form POST in a new tab.
  const openInOverleaf = () => {
    const form = document.createElement("form")
    form.method = "POST"
    form.action = "https://www.overleaf.com/docs"
    form.target = "_blank"
    form.rel = "noopener"
    const input = document.createElement("input")
    input.type = "hidden"
    input.name = "encoded_snip"
    input.value = encodeURIComponent(tex())
    form.append(input)
    document.body.append(form)
    form.submit()
    form.remove()
  }

  return (
    <div className="space-y-3">
      <Textarea
        aria-label="Notum"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={6}
        maxLength={50_000}
        placeholder={"Markdown ve LaTeX yazabilirsiniz: **kalın**, - liste, $E = mc^2$, $$\\int_0^1 x\\,dx$$"}
        className="font-mono text-sm"
      />
      {preview.trim() && (
        <div className="rounded-lg border bg-card p-3">
          <p className="mb-2 text-xs text-muted-foreground">Önizleme</p>
          <RichText text={preview} />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Checkbox id="note-public" checked={isPublic} onCheckedChange={(v) => setIsPublic(v === true)} />
          <Label htmlFor="note-public" className="text-sm font-normal">Herkesle paylaş</Label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={download} disabled={!body.trim()}>
            <Download className="h-3.5 w-3.5" />
            .tex indir
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={openInOverleaf} disabled={!body.trim()}>
            <ExternalLink className="h-3.5 w-3.5" />
            Overleaf&apos;te aç
          </Button>
          <Button size="sm" onClick={save} disabled={saving || !dirty}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Kaydet
          </Button>
        </div>
      </div>
    </div>
  )
}

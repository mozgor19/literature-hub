"use client"

import { useDeferredValue, useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2, Pencil } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { RichText } from "@/components/ui/rich-text"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { errorMessage, fetchJson } from "@/lib/fetch-json"

interface NoteState {
  body: string
  version: number
  updated_at: string | null
  updated_by: string | null
  can_edit: boolean
}

interface Props {
  /** The note of an article, of a group, or a group's note on an article. */
  articleId?: string
  spaceId?: string
  placeholder: string
  /** Told when an unsaved text may exist. */
  onEditing?: (editing: boolean) => void
}

const REFRESH_MS = 15_000
const time = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })

/** A note that several people write. Nobody's text is overwritten unseen: see NoteForm. */
export function SharedNote({ articleId, spaceId, placeholder, onEditing }: Props) {
  const queryClient = useQueryClient()
  const [editing, setEditingState] = useState<NoteState | null>(null)
  const setEditing = (start: NoteState | null) => {
    setEditingState(start)
    onEditing?.(start !== null)
  }
  const url = `/api/shared-notes?${new URLSearchParams({ ...(articleId && { article: articleId }), ...(spaceId && { space: spaceId }) })}`
  const queryKey = ["shared-note", url]
  const { data: note, error } = useQuery<NoteState, Error>({
    queryKey, queryFn: () => fetchJson(url), staleTime: 0,
    refetchInterval: editing ? false : REFRESH_MS, // paused by React Query while the tab is hidden
  })

  if (editing) {
    return (
      <NoteForm
        url={url} start={editing} placeholder={placeholder}
        onSaved={(saved) => { queryClient.setQueryData(queryKey, saved); setEditing(null) }}
        onCancel={() => { setEditing(null); void queryClient.invalidateQueries({ queryKey }) }}
      />
    )
  }
  if (!note) return error ? <p className="text-sm text-muted-foreground">{error.message}</p> : <Skeleton className="h-20 w-full" />
  return (
    <div className="space-y-3">
      {note.body.trim()
        ? <RichText text={note.body} />
        : <p className="text-sm text-muted-foreground">Henüz bir şey yazılmamış.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {note.updated_at && `Son düzenleyen: ${note.updated_by ?? "eski üye"} · ${time.format(new Date(note.updated_at))}`}
        </p>
        {note.can_edit && (
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setEditing(note)}>
            <Pencil className="h-3.5 w-3.5" />
            {note.body.trim() ? "Düzenle" : "Yazmaya başla"}
          </Button>
        )}
      </div>
    </div>
  )
}

interface FormProps {
  url: string
  start: NoteState
  placeholder: string
  onSaved: (note: NoteState) => void
  onCancel: () => void
}

/**
 * Saving names the version the text is based on. If someone else saved in the
 * meantime the server refuses; both texts are then shown, and saving again is
 * based on theirs.
 */
function NoteForm({ url, start, placeholder, onSaved, onCancel }: FormProps) {
  const [body, setBody] = useState(start.body)
  const [version, setVersion] = useState(start.version)
  const [theirs, setTheirs] = useState<NoteState | null>(null)
  const [saving, setSaving] = useState(false)
  const preview = useDeferredValue(body)
  const dirty = body !== start.body

  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])

  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch(url, {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body, version }),
      })
      if (res.status === 409) {
        const { current } = await res.json() as { current: NoteState }
        setTheirs(current)
        setVersion(current.version)
        return
      }
      if (!res.ok) throw new Error(await errorMessage(res))
      toast.success("Ortak not kaydedildi")
      onSaved(await res.json() as NoteState)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Not kaydedilemedi")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      {theirs && (
        <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p>
            Siz yazarken {theirs.updated_by ?? "başka biri"} notu değiştirdi. Aşağıda onun yazdığı duruyor; eklemek
            istediklerinizi birleştirip yeniden kaydedin. Kaydettiğinizde notun tamamı sizin metniniz olur.
          </p>
          <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded border border-amber-200 bg-white p-2 font-mono text-xs">{theirs.body}</pre>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => { setBody(`${theirs.body}\n\n${body}`); setTheirs(null) }}>İkisini alt alta koy</Button>
            <Button size="sm" variant="outline" onClick={() => onSaved(theirs)}>Benimkini bırak</Button>
          </div>
        </div>
      )}
      <Textarea
        aria-label="Ortak not" value={body} onChange={(e) => setBody(e.target.value)} autoFocus
        rows={8} maxLength={100_000} placeholder={placeholder} className="font-mono text-sm"
      />
      {preview.trim() && (
        <div className="rounded-lg border bg-card p-3">
          <p className="mb-2 text-xs text-muted-foreground">Önizleme</p>
          <RichText text={preview} />
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onCancel} disabled={saving}>Vazgeç</Button>
        <Button size="sm" onClick={save} disabled={saving || (!dirty && !theirs)}>
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {theirs ? "Yine de kaydet" : "Kaydet"}
        </Button>
      </div>
    </div>
  )
}

"use client"

import { useState } from "react"
import { Loader2, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { AiPicker } from "@/components/ai/AiPicker"
import { Button } from "@/components/ui/button"
import { sendJson } from "@/lib/fetch-json"

interface Tag { id: string | null; name: string }

interface Props {
  title: string
  abstract: string
  sourceUrl: string
  tags: Tag[]
  /** Receives the current tags plus the suggested ones; nothing is saved yet. */
  onChange: (tags: Tag[]) => void
}

/** Adds the paper's known keywords, and AI suggestions with the user's own key, for review. */
export function SuggestTagsButton({ title, abstract, sourceUrl, tags, onChange }: Props) {
  const [busy, setBusy] = useState(false)

  const suggest = async () => {
    setBusy(true)
    try {
      const suggested = await sendJson<Tag[]>("/api/ai/suggest-tags", "POST", { title, abstract, source_url: sourceUrl })
      const present = new Set(tags.map((t) => t.name.toLowerCase()))
      const added = suggested.filter((t) => !present.has(t.name))
      if (added.length === 0) toast.info("Yeni etiket önerisi yok")
      else onChange([...tags, ...added])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Etiket önerilemedi")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-1">
      <AiPicker quiet />
      <Button type="button" variant="ghost" size="sm" className="h-7 gap-1.5 text-xs" onClick={suggest} disabled={busy || !title.trim()}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
        Etiket öner
      </Button>
    </div>
  )
}

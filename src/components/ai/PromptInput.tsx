"use client"

import { useState } from "react"
import { useIsMutating } from "@tanstack/react-query"
import { Loader2, Send, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { AI_PICK, AiPicker } from "@/components/ai/AiPicker"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { sendJson } from "@/lib/fetch-json"
import type { PromptTemplate } from "@/lib/prompts"

interface Props {
  templates: PromptTemplate[]
  placeholder: string
  busy: boolean
  /** Send to the AI. Resolves to false when the text should stay in the input. */
  onAsk: (text: string) => Promise<boolean>
  /** Post without asking the AI (project chat only). */
  onPost?: (text: string) => Promise<boolean>
}

/** Chat input with ready-made prompts and one-click prompt improvement. */
export function PromptInput({ templates, placeholder, busy: answering, onAsk, onPost }: Props) {
  const picking = useIsMutating({ mutationKey: AI_PICK }) > 0
  const busy = answering || picking
  const [text, setText] = useState("")
  const [improved, setImproved] = useState<string | null>(null)
  const [improving, setImproving] = useState(false)

  const submit = async (send: (text: string) => Promise<boolean>) => {
    const value = text.trim()
    if (!value || busy) return
    setText("")
    setImproved(null)
    if (!await send(value)) setText((current) => current || value)
  }

  const improve = async () => {
    setImproving(true)
    try {
      setImproved((await sendJson<{ improved: string }>("/api/ai/improve-prompt", "POST", { prompt: text })).improved)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "İstem iyileştirilemedi")
    } finally {
      setImproving(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {templates.map(({ label, prompt }) => (
          <Button
            key={label} type="button" variant="outline" size="sm" className="h-7 text-xs"
            onClick={() => { setText(prompt); setImproved(null) }}
          >
            {label}
          </Button>
        ))}
      </div>

      {improved && (
        <div className="rounded-lg border bg-card p-3 space-y-2">
          <p className="text-xs font-medium text-muted-foreground">İyileştirilmiş istem</p>
          <p className="text-sm whitespace-pre-wrap">{improved}</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => { setText(improved); setImproved(null) }}>Bunu kullan</Button>
            <Button size="sm" variant="outline" onClick={() => setImproved(null)}>Kendi istemimi koru</Button>
          </div>
        </div>
      )}

      <Textarea
        aria-label={placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void submit(onPost ?? onAsk)
        }}
        placeholder={placeholder}
        rows={3}
        maxLength={8000}
        className="resize-none text-sm"
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="mr-auto"><AiPicker /></div>
        <Button type="button" variant="ghost" size="sm" className="gap-1.5" onClick={improve} disabled={improving || picking || !text.trim()}>
          {improving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          İstemi iyileştir
        </Button>
        <Button
          type="button" size="sm" className="gap-1.5" variant={onPost ? "outline" : "default"}
          onClick={() => submit(onAsk)} disabled={busy || !text.trim()}
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          Yapay zekâya sor
        </Button>
        {onPost && (
          <Button type="button" size="sm" className="gap-1.5" onClick={() => submit(onPost)} disabled={busy || !text.trim()}>
            <Send className="h-3.5 w-3.5" />
            Gönder
          </Button>
        )}
      </div>
    </div>
  )
}

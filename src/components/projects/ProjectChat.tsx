"use client"

import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { RichText } from "@/components/ui/rich-text"
import { PromptInput } from "@/components/ai/PromptInput"
import { fetchJson, sendJson } from "@/lib/fetch-json"
import { PROJECT_PROMPTS } from "@/lib/prompts"
import { postStream } from "@/lib/read-stream"
import { cn } from "@/lib/utils"

interface ChatMessage { id: string; is_ai: boolean; body: string; created_at: string; author: string }

const time = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })

/** Team chat of a project; Claude can be asked with the user's own API key. */
export function ProjectChat({ projectId }: { projectId: string }) {
  const queryClient = useQueryClient()
  const listRef = useRef<HTMLDivElement>(null)
  const [answer, setAnswer] = useState<string | null>(null) // while Claude is writing

  const { data: messages = [], error, isLoading } = useQuery<ChatMessage[], Error>({
    queryKey: ["project-messages", projectId],
    queryFn: () => fetchJson(`/api/projects/${projectId}/messages`),
    refetchInterval: 10_000, // paused by React Query while the tab is hidden
    staleTime: 0,
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["project-messages", projectId] })

  // Keep the newest message in view.
  const lastId = messages[messages.length - 1]?.id
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [lastId, answer])

  const post = async (body: string) => {
    try {
      await sendJson(`/api/projects/${projectId}/messages`, "POST", { body })
      await refresh()
      return true
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Mesaj gönderilemedi")
      return false
    }
  }

  const ask = async (body: string) => {
    setAnswer("")
    try {
      await postStream(`/api/projects/${projectId}/ask`, { body }, setAnswer)
      return true
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Yanıt alınamadı")
      return false
    } finally {
      await refresh()
      setAnswer(null)
    }
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Sohbet</h2>
      {error ? <p className="rounded-lg border py-6 text-center text-sm text-muted-foreground">{error.message}</p> : (
        <>
          <div ref={listRef} className="max-h-[28rem] overflow-y-auto rounded-lg border p-3 space-y-4" aria-live="polite">
            {messages.length === 0 && answer === null && (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {isLoading ? "Yükleniyor…" : "Henüz mesaj yok. Ekibe yazın veya Claude'a sorun."}
              </p>
            )}
            {messages.map((m) => (
              <div key={m.id} className={cn("space-y-1", m.is_ai && "rounded-lg bg-muted/50 p-3")}>
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  {m.is_ai && <Sparkles className="h-3 w-3" />}
                  <span className="font-medium text-foreground">{m.is_ai ? "Claude" : m.author}</span>
                  {m.is_ai && <span>({m.author} sordu)</span>}
                  · {time.format(new Date(m.created_at))}
                </p>
                <RichText text={m.body} images={!m.is_ai} />
              </div>
            ))}
            {answer !== null && (
              <div className="rounded-lg bg-muted/50 p-3">
                {answer ? <RichText text={answer} images={false} /> : (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Claude düşünüyor…
                  </p>
                )}
              </div>
            )}
          </div>
          <PromptInput templates={PROJECT_PROMPTS} placeholder="Mesaj yazın…" busy={answer !== null} onAsk={ask} onPost={post} />
        </>
      )}
    </section>
  )
}

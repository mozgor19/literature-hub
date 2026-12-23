"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { RichText } from "@/components/ui/rich-text"
import { PromptInput } from "@/components/ai/PromptInput"
import { ARTICLE_PROMPTS } from "@/lib/prompts"
import { postStream } from "@/lib/read-stream"

interface Message {
  role: "user" | "assistant"
  content: string
  /** For answers: which AI wrote it, and what it could read. */
  source?: string
}

const ACCESS: Record<string, string> = {
  full: "makalenin tam metni okundu",
  partial: "makale çok uzun, metnin baş kısmı okundu",
  pdf: "PDF dosyası okundu",
  none: "yalnızca özet ve notlar kullanıldı",
}

/** Chat about one article with the user's own AI key. Not stored on the server. */
export function ArticleChat({ articleId }: { articleId: string }) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [answer, setAnswer] = useState<string | null>(null) // while streaming
  const [fullText, setFullText] = useState(true)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  const ask = async (question: string): Promise<boolean> => {
    const next: Message[] = [...messages, { role: "user", content: question }]
    const abort = new AbortController()
    abortRef.current = abort
    setMessages(next)
    setAnswer("")
    let source = ""
    try {
      const full = await postStream(
        `/api/articles/${articleId}/chat`,
        { messages: next.map(({ role, content }) => ({ role, content })), full_text: fullText },
        setAnswer, abort.signal,
        (headers) => {
          const access = headers.get("X-Paper") ?? "none"
          source = `${headers.get("X-AI-Provider")} · ${ACCESS[access]}`
          if (fullText && access === "none") toast.info("PDF'in metni okunamadı; yanıt yalnızca özete dayanıyor")
        }
      )
      if (!full.trim()) throw new Error("Yanıt alınamadı")
      setMessages([...next, { role: "assistant", content: full, source }])
      return true
    } catch (err) {
      setMessages(messages) // an unanswered question would break the next request
      if (!abort.signal.aborted) toast.error(err instanceof Error ? err.message : "Yanıt alınamadı")
      return false
    } finally {
      setAnswer(null)
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Yapay Zeka Asistanı</h2>
        <div className="flex gap-2">
          {open && messages.length > 0 && answer === null && (
            <Button variant="ghost" size="sm" onClick={() => setMessages([])}>Yeni sohbet</Button>
          )}
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setOpen((v) => !v)}>
            <Sparkles className="h-3.5 w-3.5" />
            {open ? "Gizle" : "Makaleyi sor"}
          </Button>
        </div>
      </div>
      {open && (
        <div className="space-y-3">
          <label className="flex items-start gap-2 text-xs text-muted-foreground">
            <Checkbox checked={fullText} onCheckedChange={(v) => setFullText(v === true)} className="mt-px" />
            <span>
              Drive&apos;daki PDF&apos;in tam metnini de gönder. Kapalıyken yalnızca başlık, özet ve notlarınız gider;
              yayımlanmamış makalelerde veya daha az kullanım için kapatabilirsiniz.
            </span>
          </label>
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "rounded-lg bg-muted px-3 py-2" : "px-3"}>
              {m.role === "user" ? <p className="text-sm whitespace-pre-wrap">{m.content}</p> : (
                <>
                  <RichText text={m.content} images={false} />
                  {m.source && <p className="mt-2 text-xs text-muted-foreground">{m.source}</p>}
                </>
              )}
            </div>
          ))}
          {answer !== null && (
            <div className="px-3" aria-live="polite">
              {answer ? <RichText text={answer} images={false} /> : (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {fullText ? "Makale okunuyor, yanıt hazırlanıyor…" : "Düşünüyor…"}
                </p>
              )}
            </div>
          )}
          <PromptInput templates={ARTICLE_PROMPTS} placeholder="Makaleyle ilgili sorunuzu yazın…" busy={answer !== null} onAsk={ask} />
        </div>
      )}
    </section>
  )
}

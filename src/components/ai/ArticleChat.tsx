"use client"

import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { MessageSquareText, Plus, Sparkles, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { RichText } from "@/components/ui/rich-text"
import { SectionCard } from "@/components/ui/section-card"
import { ChatTurns, Waiting } from "@/components/ai/ChatTurns"
import { PromptInput } from "@/components/ai/PromptInput"
import { aiDate, groupChats, isAnswering, useAiChat, type AiHistoryPage, type AiTurn } from "@/components/ai/useAiHistory"
import { fetchJson, sendJson } from "@/lib/fetch-json"
import { ARTICLE_PROMPTS } from "@/lib/prompts"
import { postStream } from "@/lib/read-stream"
import { cn } from "@/lib/utils"

const SHOWN_CHATS = 3

/** Chats about one article with the user's own AI key; stored, and visible only to the user. */
export function ArticleChat({ articleId }: { articleId: string }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [chatId, setChatId] = useState<string | null>(null)
  const [allChats, setAllChats] = useState(false)
  const [pending, setPending] = useState<{ question: string; answer: string } | null>(null) // while streaming
  const [fullText, setFullText] = useState(true)
  const abortRef = useRef<AbortController | null>(null)

  const history = useQuery<AiHistoryPage, Error>({
    queryKey: ["ai-history", "article", articleId],
    queryFn: () => fetchJson(`/api/ai/history?article_id=${articleId}`),
    retry: false,
  })
  const chats = groupChats(history.data?.items ?? [])
  const { data: turns = [], isLoading, error } = useAiChat(chatId)
  const busy = pending !== null || isAnswering(turns.at(-1))

  // The server finishes and stores the answer, also when the page is left.
  useEffect(() => () => {
    if (!abortRef.current) return
    abortRef.current.abort()
    for (const key of ["ai-chat", "ai-history"]) void queryClient.invalidateQueries({ queryKey: [key] })
  }, [queryClient])

  const show = (id: string | null) => {
    setChatId(id)
    setOpen(true)
  }

  const ask = async (question: string): Promise<boolean> => {
    const id = chatId ?? crypto.randomUUID()
    const key = ["ai-chat", id]
    const abort = new AbortController()
    abortRef.current = abort
    if (!chatId) {
      queryClient.setQueryData<AiTurn[]>(key, [])
      setChatId(id)
    }
    setPending({ question, answer: "" })
    let saved = false
    let provider = ""
    let access: string | null = null
    try {
      const answer = await postStream(
        `/api/articles/${articleId}/chat`,
        {
          chat_id: id, full_text: fullText,
          messages: [
            ...turns.filter((turn) => turn.answer.trim()).flatMap((turn) => [
              { role: "user", content: turn.question }, { role: "assistant", content: turn.answer },
            ]),
            { role: "user", content: question },
          ],
        },
        (text) => setPending({ question, answer: text }), abort.signal,
        (headers) => {
          access = headers.get("X-Paper")
          provider = headers.get("X-AI-Provider") ?? ""
          saved = headers.get("X-Saved") === "1"
          if (fullText && access === "none") toast.info("PDF'in metni okunamadı; yanıt yalnızca özete dayanıyor")
          if (!saved) toast.warning("Bu yanıt geçmişe kaydedilemiyor; sayfadan çıkmadan kopyalayın", { duration: 15_000 })
        }
      )
      if (!answer.trim()) throw new Error("Yanıt alınamadı")
      queryClient.setQueryData<AiTurn[]>(key, (old = []) => [...old, {
        id: crypto.randomUUID(), question, answer, status: "done", provider, access, created_at: new Date().toISOString(),
      }])
      return true
    } catch (err) {
      if (abort.signal.aborted) return false
      if (saved) {
        // Only the connection was lost: the answer is still coming, and must not be paid for twice.
        toast.info("Bağlantı koptu; yanıt kaydedilenlerden getiriliyor")
        await queryClient.invalidateQueries({ queryKey: key })
        return true
      }
      toast.error(err instanceof Error ? err.message : "Yanıt alınamadı")
      return false
    } finally {
      if (!abort.signal.aborted) {
        abortRef.current = null
        setPending(null)
        if (saved) void queryClient.invalidateQueries({ queryKey: ["ai-history"] })
      }
    }
  }

  const remove = async (id: string) => {
    if (!confirm("Bu sohbet geçmişten kalıcı olarak silinsin mi?")) return
    try {
      await sendJson(`/api/ai/history/${id}`, "DELETE")
      if (id === chatId) setChatId(null)
      await queryClient.invalidateQueries({ queryKey: ["ai-history"] })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Silinemedi")
    }
  }

  const visibleChats = allChats ? chats : chats.slice(0, SHOWN_CHATS)

  return (
    <SectionCard
      id="yapay-zeka" icon={Sparkles} title="Yapay Zekâ Asistanı"
      note={chats.length > 0 && `${chats.length} kayıtlı sohbet`}
      action={
        <>
          {open && chatId && !busy && (
            <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => show(null)}>
              <Plus className="h-3.5 w-3.5" />
              Yeni sohbet
            </Button>
          )}
          <Button
            variant="outline" size="sm" className="gap-1.5"
            onClick={() => open ? setOpen(false) : show(chatId ?? chats[0]?.id ?? null)}
          >
            {open ? "Gizle" : "Makaleyi sor"}
          </Button>
        </>
      }
    >
      {(open || chats.length > 0 || history.error) && (
        <>
          {history.error && <p className="text-xs text-muted-foreground">Sohbet geçmişi açılamadı: {history.error.message}</p>}
          {chats.length > 0 && (
            <div className="space-y-1">
              <ul className="divide-y rounded-lg border" aria-label="Kayıtlı sohbetler">
                {visibleChats.map((chat) => (
                  <li key={chat.id} className={cn("flex items-center gap-1 pr-1", open && chat.id === chatId && "bg-primary/5")}>
                    <button
                      type="button" disabled={pending !== null} onClick={() => show(chat.id)}
                      aria-current={open && chat.id === chatId}
                      className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:text-primary"
                    >
                      <MessageSquareText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">{chat.first.question}</span>
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                        {chat.count > 1 && `${chat.count} soru · `}{aiDate.format(new Date(chat.last.created_at))}
                      </span>
                    </button>
                    <Button
                      variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                      aria-label="Sohbeti sil" disabled={busy} onClick={() => remove(chat.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </li>
                ))}
              </ul>
              {chats.length > SHOWN_CHATS && (
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setAllChats((v) => !v)}>
                  {allChats ? "Daha az göster" : `Tümünü göster (${chats.length})`}
                </Button>
              )}
            </div>
          )}
          {open && (
            <>
              {isLoading && <Waiting>Sohbet açılıyor…</Waiting>}
              {error && <p className="text-sm text-muted-foreground">{error.message}</p>}
              <ChatTurns turns={turns} />
              {pending && (
                <div className="space-y-3">
                  <p className="whitespace-pre-wrap break-words rounded-lg bg-muted px-3 py-2 text-sm">{pending.question}</p>
                  <div className="px-3" aria-live="polite">
                    {pending.answer
                      ? <RichText text={pending.answer} images={false} />
                      : <Waiting>{fullText ? "Makale okunuyor, yanıt hazırlanıyor…" : "Düşünüyor…"}</Waiting>}
                  </div>
                </div>
              )}
              <PromptInput templates={ARTICLE_PROMPTS} placeholder="Makaleyle ilgili sorunuzu yazın…" busy={busy} onAsk={ask} />
              <label className="flex items-start gap-2 text-xs text-muted-foreground">
                <Checkbox checked={fullText} onCheckedChange={(v) => setFullText(v === true)} className="mt-px" />
                <span>
                  Drive&apos;daki PDF&apos;in tam metnini de gönder. Kapalıyken yalnızca başlık, özet ve notlarınız gider;
                  yayımlanmamış makalelerde veya daha az kullanım için kapatabilirsiniz.
                </span>
              </label>
            </>
          )}
        </>
      )}
    </SectionCard>
  )
}

"use client"

import { useState } from "react"
import Link from "next/link"
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DebouncedInput } from "@/components/ui/debounced-input"
import { Skeleton } from "@/components/ui/skeleton"
import { ChatTurns, Waiting } from "@/components/ai/ChatTurns"
import { aiDate, groupChats, useAiChat, type AiChat, type AiHistoryPage } from "@/components/ai/useAiHistory"
import { fetchJson, sendJson } from "@/lib/fetch-json"
import type { AiKind } from "@/types/database"

const KINDS: Array<{ id: AiKind | ""; label: string }> = [
  { id: "", label: "Tümü" }, { id: "article", label: "Makale" }, { id: "project", label: "Proje" },
  { id: "roadmap", label: "Yol haritası" }, { id: "tags", label: "Etiket" }, { id: "prompt", label: "İstem" },
]
const KIND_LABEL = Object.fromEntries(KINDS.map(({ id, label }) => [id, label]))

/** All of the user's AI questions, with their stored answers. */
export function AiHistory() {
  const [kind, setKind] = useState<AiKind | "">("")
  const [q, setQ] = useState("")
  const { data, isLoading, error, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useInfiniteQuery<AiHistoryPage, Error>({
      queryKey: ["ai-history", "all", kind, q],
      queryFn: ({ pageParam }) => fetchJson(`/api/ai/history?${new URLSearchParams({
        ...(kind && { kind }), ...(q.trim() && { q: q.trim() }), ...(pageParam ? { before: String(pageParam) } : {}),
      })}`),
      initialPageParam: "",
      getNextPageParam: (page) => page.more ? page.items.at(-1)?.created_at : undefined,
    })
  const chats = groupChats(data?.pages.flatMap((page) => page.items) ?? [])

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="space-y-2">
        <Button asChild variant="ghost" size="sm" className="-ml-3 text-muted-foreground">
          <Link href="/profile"><ArrowLeft className="h-4 w-4" />Profilim</Link>
        </Button>
        <h1 className="text-2xl font-bold">Yapay zekâ geçmişi</h1>
        <p className="text-sm text-muted-foreground">
          Sorduğunuz her şey yanıtıyla burada durur; yeniden okumak ücretsizdir. Yalnızca siz görürsünüz.
        </p>
      </div>
      <DebouncedInput value={q} onCommit={setQ} placeholder="Soru, yanıt veya makale adında ara…" aria-label="Geçmişte ara" />
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>
            <Badge variant={kind === id ? "default" : "outline"} className="cursor-pointer text-xs hover:opacity-80 transition-opacity">
              {label}
            </Badge>
          </button>
        ))}
      </div>
      {isLoading && <div className="space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-20 w-full" />)}</div>}
      {error && <p className="text-sm text-muted-foreground">{error.message}</p>}
      {data && chats.length === 0 && (
        <p className="rounded-xl border py-10 text-center text-sm text-muted-foreground">
          {q || kind ? "Eşleşen kayıt yok." : "Henüz kayıt yok. Sorduğunuz sorular burada birikecek."}
        </p>
      )}
      <div className="space-y-3">{chats.map((chat) => <ChatCard key={chat.id} chat={chat} />)}</div>
      {hasNextPage && (
        <Button variant="outline" size="sm" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>Daha eskileri göster</Button>
      )}
    </div>
  )
}

function ChatCard({ chat }: { chat: AiChat }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const { data: turns, error } = useAiChat(open ? chat.id : null)
  const { first, last } = chat
  const href = first.article_id ? `/articles/${first.article_id}#yapay-zeka` : first.project_id ? `/projects/${first.project_id}` : null

  const remove = async () => {
    if (!confirm("Bu kayıt kalıcı olarak silinsin mi?")) return
    try {
      await sendJson(`/api/ai/history/${chat.id}`, "DELETE")
      await queryClient.invalidateQueries({ queryKey: ["ai-history"] })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Silinemedi")
    }
  }

  return (
    <article className="overflow-hidden rounded-xl border bg-card">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-start gap-3 p-4 text-left hover:bg-accent/30 transition-colors">
        <span className="min-w-0 flex-1 space-y-1">
          <span className="block truncate text-sm font-medium">{first.question}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {[KIND_LABEL[chat.kind], first.subject !== first.question && first.subject, chat.count > 1 && `${chat.count} soru`,
              last.provider, aiDate.format(new Date(last.created_at))].filter(Boolean).join(" · ")}
          </span>
        </span>
        {open ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
      </button>
      {open && (
        <div className="space-y-4 border-t p-4">
          {error ? <p className="text-sm text-muted-foreground">{error.message}</p>
            : turns ? <ChatTurns turns={turns} /> : <Waiting>Açılıyor…</Waiting>}
          <div className="flex items-center justify-between gap-2">
            {href ? (
              <Button asChild variant="outline" size="sm" className="gap-1.5">
                <Link href={href}>{first.article_id ? "Makaleye git" : "Projeye git"}<ArrowRight className="h-3.5 w-3.5" /></Link>
              </Button>
            ) : <span />}
            <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground hover:text-destructive" onClick={remove}>
              <Trash2 className="h-3.5 w-3.5" />
              Sil
            </Button>
          </div>
        </div>
      )}
    </article>
  )
}

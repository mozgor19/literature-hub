import { useQuery } from "@tanstack/react-query"
import { fetchJson } from "@/lib/fetch-json"
import type { AiKind, AiQueryRow } from "@/types/database"

export type AiTurn = Pick<AiQueryRow, "id" | "question" | "answer" | "status" | "provider" | "access" | "created_at">
export type AiItem = Pick<AiQueryRow,
  "id" | "chat_id" | "kind" | "article_id" | "project_id" | "subject" | "question" | "provider" | "status" | "created_at">
export interface AiHistoryPage { items: AiItem[]; more: boolean }

export interface AiChat { id: string; kind: AiKind; first: AiItem; last: AiItem; count: number }

/** Group questions (newest first) into chats, the most recently used first. */
export function groupChats(items: AiItem[]): AiChat[] {
  const chats = new Map<string, AiChat>()
  for (const item of items) {
    const chat = chats.get(item.chat_id)
    if (!chat) chats.set(item.chat_id, { id: item.chat_id, kind: item.kind, first: item, last: item, count: 1 })
    else { chat.first = item; chat.count++ }
  }
  return [...chats.values()]
}

// The server stops after five minutes; an answer that is not there by then never comes.
const GIVE_UP = 6 * 60_000
export const isAnswering = (turn: AiTurn | undefined) =>
  turn?.status === "answering" && Date.now() - Date.parse(turn.created_at) < GIVE_UP

/** One stored chat. An answer still being written on the server appears when it is ready. */
export function useAiChat(chatId: string | null) {
  return useQuery<AiTurn[], Error>({
    queryKey: ["ai-chat", chatId],
    queryFn: () => fetchJson(`/api/ai/history/${chatId}`),
    enabled: chatId !== null,
    staleTime: Infinity,
    refetchInterval: ({ state }) => isAnswering(state.data?.at(-1)) ? 4000 : false,
  })
}

export const aiDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })

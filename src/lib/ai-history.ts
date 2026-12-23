import { randomUUID } from "node:crypto"
import { supabase } from "@/lib/supabase"
import type { AiKind, AiStatus } from "@/types/database"

/**
 * Every AI question and its answer is stored, so nobody pays twice for the same
 * answer. A failure to store is logged, never shown instead of the answer.
 */
export interface AiQuery {
  userId: string
  kind: AiKind
  question: string
  provider: string
  subject?: string
  chatId?: string
  articleId?: string
  projectId?: string
  companyId?: string
  access?: string
}

const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value)

async function insert(query: AiQuery, answer: string, status: AiStatus): Promise<string | null> {
  const { data, error } = await supabase.from("ai_queries").insert({
    user_id: query.userId, kind: query.kind, chat_id: query.chatId ?? randomUUID(),
    article_id: query.articleId ?? null, project_id: query.projectId ?? null, company_id: query.companyId ?? null,
    subject: query.subject ?? "", question: query.question, provider: query.provider, access: query.access ?? null,
    answer, status,
  }).select("id").single()
  if (error) console.error("Saving an AI question failed:", error.message)
  return data?.id ?? null
}

/** Store a finished answer. */
export async function saveAnswer(query: AiQuery, answer: string): Promise<void> {
  await insert(query, answer, "done")
}

/** Store a question before its answer is streamed, so that it survives whatever happens to the page. */
export async function openRecord(query: AiQuery) {
  const id = await insert(query, "", "answering")
  return {
    saved: id !== null,
    async finish(answer: string, complete: boolean, provider = query.provider): Promise<void> {
      if (!id) return
      const { error } = await supabase.from("ai_queries")
        .update({ answer, provider, status: complete ? "done" : "interrupted" }).eq("id", id)
      if (error) console.error("Saving an AI answer failed:", error.message)
    },
    /** The provider refused before answering: nothing to keep. */
    async discard(): Promise<void> {
      if (id) await supabase.from("ai_queries").delete().eq("id", id)
    },
  }
}

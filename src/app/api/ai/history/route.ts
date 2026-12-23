import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, must, route, text } from "@/lib/api"
import { isUuid } from "@/lib/ai-history"
import { ilikeAny } from "@/lib/postgrest"
import { AI_KINDS, type AiKind } from "@/types/database"

const PAGE = 100
const PREVIEW = 300

// GET ?article_id= | ?company_id= | ?kind= | ?q= | ?before=<created_at>
// The user's own questions, newest first, without the answers (see [chatId]).
export const GET = route(async ({ request, userId }) => {
  const params = new URL(request.url).searchParams
  let query = supabase.from("ai_queries")
    .select("id, chat_id, kind, article_id, project_id, subject, question, provider, status, created_at")
    .eq("user_id", userId).order("created_at", { ascending: false }).limit(PAGE)

  for (const column of ["article_id", "company_id"] as const) {
    const id = params.get(column)
    if (id && !isUuid(id)) throw new ApiError(400, "Geçersiz kimlik")
    if (id) query = query.eq(column, id)
  }
  const kind = params.get("kind")
  if (kind) {
    if (!AI_KINDS.includes(kind as AiKind)) throw new ApiError(400, "Geçersiz tür")
    query = query.eq("kind", kind as AiKind)
  }
  const q = text(params.get("q"), 200)
  if (q) query = query.or(ilikeAny(["subject", "question", "answer"], q))
  const before = params.get("before")
  if (before) {
    if (Number.isNaN(Date.parse(before))) throw new ApiError(400, "Geçersiz tarih")
    query = query.lt("created_at", before)
  }

  const items = must(await query)
  return NextResponse.json({
    items: items.map((item) => ({ ...item, question: item.question.slice(0, PREVIEW) })),
    more: items.length === PAGE,
  })
})

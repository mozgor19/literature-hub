import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { articleAudience, requireArticle } from "@/lib/access"
import { ApiError, jsonBody, must, route } from "@/lib/api"

const MAX_RECIPIENTS = 50

// POST { user_ids } — notify the chosen members about this article.
export const POST = route<{ id: string }>(async ({ request, params: { id }, userId }) => {
  const { user_ids } = await jsonBody(request)
  if (!Array.isArray(user_ids) || !user_ids.every((u) => typeof u === "string")) throw new ApiError(400, "Geçersiz istek")
  const wanted = [...new Set(user_ids as string[])].filter((u) => u !== userId)
  if (wanted.length === 0 || wanted.length > MAX_RECIPIENTS) {
    throw new ApiError(400, `1 ile ${MAX_RECIPIENTS} arasında kişi seçin`)
  }
  await requireArticle(userId, id)
  const audience = await articleAudience(id)
  if (!wanted.every((user) => audience.has(user))) {
    throw new ApiError(409, "Seçtiğiniz kişilerden bazıları bu gizli makaleyi göremiyor. Önce makaleyi onlarla paylaşın")
  }

  // Someone who has not read the previous recommendation yet is not notified again.
  const waiting = must(await supabase
    .from("notifications").select("user_id")
    .eq("type", "article_recommended").eq("article_id", id).eq("actor_id", userId).eq("is_read", false)
    .in("user_id", wanted))
  const recipients = wanted.filter((u) => !waiting.some((w) => w.user_id === u))
  if (recipients.length > 0) {
    const { error } = await supabase.from("notifications").insert(recipients.map((user_id) => ({
      user_id, type: "article_recommended", actor_id: userId, article_id: id,
    })))
    // The allowed types are listed in a CHECK constraint, extended by migration 015.
    if (error?.code === "23514") throw new ApiError(503, "Bu özellik için veritabanı migration'ı henüz uygulanmamış")
    if (error) must({ data: null, error })
  }
  return NextResponse.json({ sent: recipients.length }, { status: 201 })
})

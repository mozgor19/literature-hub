import { NextResponse } from "next/server"
import { requireSharing, visibleArticles } from "@/lib/access"
import { ApiError, jsonBody, must, route } from "@/lib/api"
import { changeSharing, parseSharing, requireArticleOwner } from "@/lib/sharing"
import { supabase } from "@/lib/supabase"

type Params = { id: string }

export const maxDuration = 120 // the PDF may have to be copied to another Drive

// GET — who can see the article. Anyone who sees it may know with whom it is shared.
export const GET = route<Params>(async ({ params: { id }, userId, admin }) => {
  await requireSharing()
  const article = must(await (await visibleArticles(userId)).select("visibility, added_by").eq("id", id).single())
  const [shares, links] = await Promise.all([
    supabase.from("article_shares").select("user_id").eq("article_id", id),
    supabase.from("space_articles").select("space_id").eq("article_id", id),
  ])
  return NextResponse.json({
    visibility: article.visibility,
    user_ids: must(shares).map((s) => s.user_id),
    space_ids: must(links).map((l) => l.space_id),
    can_change: article.added_by === userId || (admin && article.added_by === null),
  })
})

// PUT { visibility, user_ids, space_ids } — owner only.
export const PUT = route<Params>(async ({ request, params: { id }, userId, admin }) => {
  const article = await requireArticleOwner(id, userId, admin)
  const body = await jsonBody(request)
  if (body.visibility === undefined) throw new ApiError(400, "Görünürlük seçin")
  const links = must(await supabase.from("space_articles").select("space_id").eq("article_id", id))
  await changeSharing(article, await parseSharing(body, userId, links.map((l) => l.space_id)), userId)
  return NextResponse.json({ ok: true })
})

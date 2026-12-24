import { NextResponse } from "next/server"
import { visibleArticles } from "@/lib/access"
import { ApiError, jsonBody, must, route } from "@/lib/api"
import { notifyShared } from "@/lib/sharing"
import { requireSpaceMember } from "@/lib/spaces"
import { supabase } from "@/lib/supabase"

type Params = { id: string }

// POST { article_id } — a member adds an article. A private one becomes visible to
// the whole group, so only its owner may do that.
export const POST = route<Params>(async ({ request, params: { id }, userId }) => {
  await requireSpaceMember(id, userId)
  const { article_id } = await jsonBody(request)
  if (typeof article_id !== "string") throw new ApiError(400, "article_id zorunludur")
  const article = must(await (await visibleArticles(userId)).select("id, visibility, added_by").eq("id", article_id).single())
  const isPrivate = article.visibility === "restricted"
  if (isPrivate && article.added_by !== userId) {
    throw new ApiError(403, "Bu gizli makaleyi gruba yalnızca ekleyen kişi açabilir")
  }
  const added = must(await supabase.from("space_articles")
    .upsert({ space_id: id, article_id, added_by: userId }, { onConflict: "space_id,article_id", ignoreDuplicates: true })
    .select("article_id"))
  if (isPrivate && added.length > 0) {
    const members = must(await supabase.from("space_members").select("user_id").eq("space_id", id).neq("user_id", userId))
    await notifyShared(article_id, userId, members.map((m) => m.user_id))
  }
  return NextResponse.json({ ok: true }, { status: 201 })
})

// DELETE ?article_id= — takes it out of the group; the article itself stays.
export const DELETE = route<Params>(async ({ request, params: { id }, userId }) => {
  const articleId = new URL(request.url).searchParams.get("article_id")
  if (!articleId) throw new ApiError(400, "article_id zorunludur")
  const { role } = await requireSpaceMember(id, userId)
  const [link, article] = await Promise.all([
    supabase.from("space_articles").select("added_by").eq("space_id", id).eq("article_id", articleId).single(),
    supabase.from("articles").select("added_by").eq("id", articleId).single(),
  ])
  if (role !== "manager" && must(link).added_by !== userId && must(article).added_by !== userId) {
    throw new ApiError(403, "Makaleyi gruptan yalnızca ekleyen kişi veya grup yöneticisi çıkarabilir")
  }
  must(await supabase.from("space_articles").delete().eq("space_id", id).eq("article_id", articleId).select("article_id"))
  return NextResponse.json({ ok: true })
})

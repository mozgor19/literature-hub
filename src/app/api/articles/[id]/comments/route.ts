import { NextResponse, after } from "next/server"
import { supabase } from "@/lib/supabase"
import { articleAudience, requireArticle } from "@/lib/access"
import { ApiError, jsonBody, route, text } from "@/lib/api"

async function createNotifications({
  commentId,
  articleId,
  actorId,
  parentId,
}: {
  commentId: string
  articleId: string
  actorId: string
  parentId: string | null
}) {
  const inserts: Array<{
    user_id: string
    type: string
    article_id: string
    comment_id: string
    actor_id: string
  }> = []

  if (parentId) {
    // Reply: notify the parent comment's author (if different from replier)
    const { data: parent } = await supabase
      .from("comments")
      .select("user_id")
      .eq("id", parentId)
      .single()
    if (parent && parent.user_id !== actorId) {
      inserts.push({
        user_id: parent.user_id,
        type: "reply_to_comment",
        article_id: articleId,
        comment_id: commentId,
        actor_id: actorId,
      })
    }
  } else {
    // Top-level comment: notify the article uploader (if different from commenter)
    const { data: article } = await supabase
      .from("articles")
      .select("added_by")
      .eq("id", articleId)
      .single()
    if (article?.added_by && article.added_by !== actorId) {
      inserts.push({
        user_id: article.added_by,
        type: "comment_on_article",
        article_id: articleId,
        comment_id: commentId,
        actor_id: actorId,
      })
    }
  }

  // The author of an older comment may have lost access to the article since.
  const audience = inserts.length > 0 ? await articleAudience(articleId) : null
  if (audience && inserts.every((n) => audience.has(n.user_id))) {
    await supabase.from("notifications").insert(inserts)
  }
}

type Params = { id: string }

export const GET = route<Params>(async ({ params: { id: article_id }, userId }) => {
  await requireArticle(userId, article_id)

  const { data, error } = await supabase
    .from("comments")
    .select(`id, article_id, user_id, parent_id, body, created_at, updated_at, is_edited, is_deleted,
      user:users!user_id(id, name, email, image)`)
    .eq("article_id", article_id)
    .order("created_at", { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const all = data ?? []

  // Build parent→children map for descendant lookup
  const children = new Map<string | null, string[]>()
  const deletedById = new Map(all.map((c) => [c.id, c.is_deleted]))
  for (const c of all) {
    const list = children.get(c.parent_id) ?? []
    list.push(c.id)
    children.set(c.parent_id, list)
  }

  // Returns true if any descendant is not deleted
  function hasLivingDescendant(id: string): boolean {
    return (children.get(id) ?? []).some(
      (cid) => !deletedById.get(cid) || hasLivingDescendant(cid)
    )
  }

  // Soft-deleted comments only kept when they anchor a living reply thread
  const comments = all
    .filter((c) => !c.is_deleted || hasLivingDescendant(c.id))
    .map((c) => ({ ...c, body: c.is_deleted ? null : c.body }))

  return NextResponse.json(comments)
})

export const POST = route<Params>(async ({ request, params: { id: article_id }, userId }) => {
  const input = await jsonBody(request)
  const trimmed = text(input.body, 8000)
  if (!trimmed) throw new ApiError(400, "Yorum boş olamaz")
  const parent_id = text(input.parent_id)
  await requireArticle(userId, article_id)

  // If replying, verify the parent belongs to the same article and is top-level
  if (parent_id) {
    const { data: parent } = await supabase
      .from("comments")
      .select("id, article_id, parent_id")
      .eq("id", parent_id)
      .single()
    if (!parent || parent.article_id !== article_id) {
      throw new ApiError(400, "Geçersiz üst yorum")
    }
  }

  const { data, error } = await supabase
    .from("comments")
    .insert({ article_id, user_id: userId, parent_id, body: trimmed })
    .select(`id, article_id, user_id, parent_id, body, created_at, updated_at, is_edited, is_deleted,
      user:users!user_id(id, name, email, image)`)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // ── Notifications: after the response, but kept alive until they finish ─────
  after(() => createNotifications({
    commentId: data.id,
    articleId: article_id,
    actorId: userId,
    parentId: parent_id,
  }))

  return NextResponse.json(data, { status: 201 })
})

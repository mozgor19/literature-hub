import { ApiError, idList, must } from "@/lib/api"
import { articleAudience, requireSharing, visibleArticles } from "@/lib/access"
import { memberSpaceIds } from "@/lib/spaces"
import { fieldPlace, isInFieldFolder, privatePlace, relocatePdf } from "@/lib/storage"
import { supabase } from "@/lib/supabase"
import type { Visibility } from "@/types/database"

/** Who may see an article: everyone, or only its owner plus the chosen people and groups. */
export interface Sharing {
  visibility: Visibility
  /** Always empty for a public article. */
  userIds: string[]
  spaceIds: string[]
}

/** Validate the choice sent by the browser. A group can only be added by one of its members. */
export async function parseSharing(
  input: { visibility?: unknown; user_ids?: unknown; space_ids?: unknown },
  userId: string,
  currentSpaceIds: string[] = [],
): Promise<Sharing> {
  const visibility = input.visibility ?? "public"
  if (visibility !== "public" && visibility !== "restricted") throw new ApiError(400, "Geçersiz görünürlük")
  const spaceIds = idList(input.space_ids)
  const userIds = visibility === "restricted" ? idList(input.user_ids).filter((id) => id !== userId) : []
  if (visibility === "public" && spaceIds.length === 0) return { visibility, userIds, spaceIds }

  await requireSharing()
  const added = spaceIds.filter((id) => !currentSpaceIds.includes(id))
  if (added.length > 0) {
    const mine = await memberSpaceIds(userId)
    if (!added.every((id) => mine.has(id))) throw new ApiError(403, "Yalnızca üyesi olduğunuz gruplara ekleyebilirsiniz")
  }
  return { visibility, userIds, spaceIds }
}

/** Make the stored people and groups of an article equal to `sharing`. New entries are written before old ones go. */
export async function saveAudience(articleId: string, sharing: Sharing, actorId: string): Promise<void> {
  const { userIds, spaceIds } = sharing
  if (userIds.length > 0) {
    must(await supabase.from("article_shares")
      .upsert(userIds.map((user_id) => ({ article_id: articleId, user_id })), { onConflict: "article_id,user_id", ignoreDuplicates: true })
      .select("user_id"))
  }
  if (spaceIds.length > 0) {
    must(await supabase.from("space_articles")
      .upsert(spaceIds.map((space_id) => ({ space_id, article_id: articleId, added_by: actorId })), { onConflict: "space_id,article_id", ignoreDuplicates: true })
      .select("space_id"))
  }
  let shares = supabase.from("article_shares").delete().eq("article_id", articleId)
  if (userIds.length > 0) shares = shares.not("user_id", "in", `(${userIds.join(",")})`)
  let links = supabase.from("space_articles").delete().eq("article_id", articleId)
  if (spaceIds.length > 0) links = links.not("space_id", "in", `(${spaceIds.join(",")})`)
  must(await shares.select("user_id"))
  must(await links.select("space_id"))
}

/** The article for its owner; only they decide who sees it. An article without an owner falls to the admins. */
export async function requireArticleOwner(articleId: string, userId: string, admin: boolean) {
  await requireSharing()
  const { data, error } = await (await visibleArticles(userId)).select("*").eq("id", articleId).maybeSingle()
  if (error) must({ data: null, error })
  if (!data) throw new ApiError(404, "Makale bulunamadı")
  if (data.added_by !== userId && !(admin && data.added_by === null)) {
    throw new ApiError(403, "Kimlerin göreceğini yalnızca makaleyi ekleyen kişi değiştirebilir")
  }
  return data
}

type OwnedArticle = Awaited<ReturnType<typeof requireArticleOwner>>

/**
 * Change who may see an article. Closing it restricts the record before anything
 * else, so nobody keeps access through a later failure; opening does so only once
 * the file has been moved.
 */
export async function changeSharing(article: OwnedArticle, sharing: Sharing, actorId: string): Promise<void> {
  const before = await articleAudience(article.id)
  const opening = sharing.visibility === "public"

  const update = async (values: Partial<OwnedArticle>) =>
    must(await supabase.from("articles").update(values).eq("id", article.id).select("id").single())

  if (!opening && article.visibility !== "restricted") await update({ visibility: "restricted" })
  // Compares with where the file is, so repeating a change that failed halfway completes it.
  if (opening !== isInFieldFolder(article)) {
    const place = opening
      ? await fieldPlace(article.field_id)
      : await privatePlace(article.added_by ?? actorId, sharing.spaceIds)
    const { at, done, undo } = await relocatePdf(article.id, article, place)
    try {
      await update({ ...at, visibility: sharing.visibility })
    } catch (err) {
      await undo()
      throw err
    }
    await done()
  } else if (opening && article.visibility !== "public") {
    await update({ visibility: "public" })
  }
  await saveAudience(article.id, sharing, actorId)

  if (opening) return // like any public article, it does not announce itself again
  const added = [...await articleAudience(article.id)].filter((id) => !before.has(id) && id !== actorId)
  await notifyShared(article.id, actorId, added)
}

/** Best effort: the sharing itself has already succeeded. */
export async function notifyShared(articleId: string, actorId: string, userIds: string[]): Promise<void> {
  if (userIds.length === 0) return
  const { error } = await supabase.from("notifications").insert(userIds.map((user_id) => ({
    user_id, type: "article_shared", actor_id: actorId, article_id: articleId,
  })))
  if (error) console.error("Share notifications failed:", error.message)
}

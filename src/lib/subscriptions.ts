import { articleAudience } from "@/lib/access"
import { supabase } from "@/lib/supabase"

/**
 * Users to notify about a new article: never someone who can't see it.
 *
 * A user without subscriptions gets every new article, as before subscriptions
 * existed. A user with at least one gets only matching articles; a subscription
 * to a field also covers its sub-fields.
 */
export async function newArticleRecipients(input: {
  articleId: string
  actorId: string
  fieldId: string
  tagIds: string[]
  authorIds: string[]
}): Promise<string[]> {
  const [audience, subsResult, fieldsResult] = await Promise.all([
    articleAudience(input.articleId),
    supabase.from("subscriptions").select("user_id, field_id, tag_id, author_id"),
    supabase.from("fields").select("id, parent_id"),
  ])
  const userIds = [...audience].filter((id) => id !== input.actorId)
  // Table missing (migration not applied yet) or unreadable: keep notifying everyone.
  if (subsResult.error || fieldsResult.error) return userIds

  const parentOf = new Map(fieldsResult.data.map((f) => [f.id, f.parent_id]))
  const matching = new Set<string>()
  let current: string | null | undefined = input.fieldId
  while (current && !matching.has(`field:${current}`)) {
    matching.add(`field:${current}`)
    current = parentOf.get(current)
  }
  input.tagIds.forEach((id) => matching.add(`tag:${id}`))
  input.authorIds.forEach((id) => matching.add(`author:${id}`))

  const subscribed = new Set<string>()
  const matched = new Set<string>()
  for (const sub of subsResult.data) {
    subscribed.add(sub.user_id)
    if (
      matching.has(`field:${sub.field_id}`) ||
      matching.has(`tag:${sub.tag_id}`) ||
      matching.has(`author:${sub.author_id}`)
    ) matched.add(sub.user_id)
  }
  return userIds.filter((id) => !subscribed.has(id) || matched.has(id))
}

import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { visibleArticleIds } from "@/lib/access"
import { must, route } from "@/lib/api"
import { hideTitles } from "@/lib/activity"

// GET — the latest 100 entries: an admin sees those of everyone, others their own
// and those about articles they added.
export const GET = route(async ({ userId, admin }) => {
  let query = supabase
    .from("activity_log")
    .select(`
      id, action_type, created_at, undone_at, undo_log_id,
      old_value, new_value, article_id, actor_id,
      actor:users!actor_id(id, name, email),
      field:fields!field_id(id, name),
      article:articles!article_id(id, title)
    `)
    .order("created_at", { ascending: false })
    .limit(100)

  if (!admin) {
    const own = must(await supabase.from("articles").select("id").eq("added_by", userId))
    query = query.or(
      `actor_id.eq.${userId}${own.length > 0 ? `,article_id.in.(${own.map((a) => a.id).join(",")})` : ""}`
    )
  }

  const entries = must(await query)
  const articleIds = [...new Set(entries.map((e) => e.article_id).filter((id): id is string => !!id))]
  return NextResponse.json(hideTitles(entries, userId, await visibleArticleIds(userId, articleIds)))
})

import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { isAdmin } from "@/lib/permissions"

export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  let query = supabase
    .from("activity_log")
    .select(`
      id, action_type, created_at, undone_at, undo_log_id,
      old_value, new_value,
      actor:users!actor_id(id, name, email),
      field:fields!field_id(id, name),
      article:articles!article_id(id, title)
    `)
    .order("created_at", { ascending: false })
    .limit(100)

  // Admins see all; others see only entries they're actor of OR that affect their own articles
  if (!isAdmin(session.user.email)) {
    // Own-actor entries + entries where the article belongs to them
    const { data: ownArticleIds } = await supabase
      .from("articles")
      .select("id")
      .eq("added_by", session.user.id)

    const ids = (ownArticleIds ?? []).map((a) => a.id)
    // We can't do an OR across actor_id + article_id in one Supabase filter cleanly,
    // so we fetch all actor entries plus article-related ones and merge client-side.
    // For now, return actor's own entries + entries for their articles.
    query = query.or(
      `actor_id.eq.${session.user.id}${ids.length > 0 ? `,article_id.in.(${ids.join(",")})` : ""}`
    )
  }

  const { data, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data ?? [])
}

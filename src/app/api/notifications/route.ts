import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { sharingReady, visibleArticleIds } from "@/lib/access"

// ── GET /api/notifications  —  fetch current user's notifications ─────────────
export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const columns: string = `
      ${await sharingReady() ? "space:spaces!space_id(id, name)," : ""}
      id, type, is_read, created_at, comment_id, pending_action_id,
      article:articles!article_id(id, title),
      actor:users!actor_id(id, name, email, image),
      pending_action:pending_field_actions!pending_action_id(
        id, action_type, new_name,
        field:fields!field_id(name)
      )`
  const { data, error } = await supabase
    .from("notifications")
    .select(columns)
    .eq("user_id", session.user.id)
    .order("created_at", { ascending: false })
    .limit(30)
    .overrideTypes<Array<{ article: { id: string } | null }>, { merge: false }>()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // An article may have been restricted after it was announced.
  const articleIds = [...new Set(data.map((n) => n.article?.id).filter((id): id is string => !!id))]
  const visible = await visibleArticleIds(session.user.id, articleIds)
  return NextResponse.json(data.map((n) => (n.article && !visible.has(n.article.id) ? { ...n, article: null } : n)))
}

// ── PATCH /api/notifications  —  mark all as read ────────────────────────────
export async function PATCH() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true })
    .eq("user_id", session.user.id)
    .eq("is_read", false)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

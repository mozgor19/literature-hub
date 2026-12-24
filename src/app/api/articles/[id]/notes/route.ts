import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { requireArticle } from "@/lib/access"
import { ApiError, jsonBody, must, route } from "@/lib/api"

type Params = { id: string }
const MAX_NOTE = 50_000

// GET — the caller's own note plus notes other users chose to share.
export const GET = route<Params>(async ({ params: { id }, userId }) => {
  await requireArticle(userId, id)
  const [mine, shared] = await Promise.all([
    supabase.from("article_notes").select("body, is_public, updated_at")
      .eq("article_id", id).eq("user_id", userId).maybeSingle(),
    supabase.from("article_notes").select("user_id, body, updated_at")
      .eq("article_id", id).eq("is_public", true).neq("user_id", userId)
      .order("updated_at", { ascending: false }),
  ])
  const notes = must(shared)
  if (mine.error) must(mine)
  const { data: users } = notes.length > 0
    ? await supabase.from("users").select("id, name, email").in("id", notes.map((n) => n.user_id))
    : { data: [] }
  const nameById = new Map((users ?? []).map((u) => [u.id, u.name ?? u.email]))
  return NextResponse.json({
    mine: mine.data,
    shared: notes.map((n) => ({ ...n, author: nameById.get(n.user_id) ?? "?" })),
  })
})

// PUT { body, is_public } — create or update the caller's own note.
export const PUT = route<Params>(async ({ request, params: { id }, userId }) => {
  await requireArticle(userId, id)
  const input = await jsonBody(request)
  const body = typeof input.body === "string" ? input.body : ""
  if (body.length > MAX_NOTE) throw new ApiError(400, "Not çok uzun (en fazla 50.000 karakter)")
  const saved = must(await supabase
    .from("article_notes")
    .upsert(
      {
        user_id: userId, article_id: id, body,
        is_public: input.is_public === true, updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,article_id" }
    )
    .select("body, is_public, updated_at")
    .single())
  return NextResponse.json(saved)
})

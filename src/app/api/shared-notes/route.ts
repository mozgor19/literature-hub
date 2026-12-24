import { NextResponse } from "next/server"
import { requireArticle, requireSharing } from "@/lib/access"
import { ApiError, isUuid, jsonBody, must, route } from "@/lib/api"
import { requireSpace, requireSpaceMember } from "@/lib/spaces"
import { supabase } from "@/lib/supabase"

const MAX_NOTE = 100_000

interface Target { articleId: string | null; spaceId: string | null }

/** ?article= : everyone who sees the article. ?space= : the group. Both: the group's own note on the article. */
function parseTarget(url: string): Target {
  const params = new URL(url).searchParams
  const [articleId, spaceId] = [params.get("article"), params.get("space")]
  if ((!articleId && !spaceId) || (articleId && !isUuid(articleId)) || (spaceId && !isUuid(spaceId))) {
    throw new ApiError(400, "Geçersiz not")
  }
  return { articleId, spaceId }
}

async function readNote({ articleId, spaceId }: Target) {
  let query = supabase.from("shared_notes").select("body, version, updated_at, editor:users!updated_by(name, email)" as string)
  query = articleId ? query.eq("article_id", articleId) : query.is("article_id", null)
  query = spaceId ? query.eq("space_id", spaceId) : query.is("space_id", null)
  const { data, error } = await query.maybeSingle()
  if (error) must({ data: null, error })
  const note = data as unknown as {
    body: string; version: number; updated_at: string; editor: { name: string | null; email: string } | null
  } | null
  return note
    ? { body: note.body, version: note.version, updated_at: note.updated_at, updated_by: note.editor?.name ?? note.editor?.email ?? null }
    : { body: "", version: 0, updated_at: null, updated_by: null }
}

export const GET = route(async ({ request, userId }) => {
  await requireSharing()
  const target = parseTarget(request.url)
  const [, space] = await Promise.all([
    target.articleId ? requireArticle(userId, target.articleId) : null,
    target.spaceId ? requireSpace(target.spaceId, userId) : null,
  ])
  // A group's note on an article is internal, also when the group itself is public.
  if (target.articleId && space && !space.role) throw new ApiError(403, "Bu notu yalnızca grup üyeleri görebilir")
  return NextResponse.json({ ...await readNote(target), can_edit: !space || !!space.role })
})

// PUT { body, version } — `version` is the one the edit started from. If someone saved
// in between, nothing is overwritten: 409 with the current note.
export const PUT = route(async ({ request, userId }) => {
  await requireSharing()
  const target = parseTarget(request.url)
  const { body, version } = await jsonBody(request)
  if (typeof body !== "string" || !Number.isInteger(version)) throw new ApiError(400, "Geçersiz istek")
  if (body.length > MAX_NOTE) throw new ApiError(400, "Not çok uzun (en fazla 100.000 karakter)")
  if (target.articleId) await requireArticle(userId, target.articleId)
  if (target.spaceId) await requireSpaceMember(target.spaceId, userId)

  const change = { body, updated_by: userId, updated_at: new Date().toISOString() }
  let saved = false
  if (version === 0) {
    const { error } = await supabase.from("shared_notes").insert({ article_id: target.articleId, space_id: target.spaceId, ...change })
    if (error && error.code !== "23505") must({ data: null, error })
    saved = !error
  } else {
    let query = supabase.from("shared_notes").update({ ...change, version: (version as number) + 1 }).eq("version", version as number)
    query = target.articleId ? query.eq("article_id", target.articleId) : query.is("article_id", null)
    query = target.spaceId ? query.eq("space_id", target.spaceId) : query.is("space_id", null)
    saved = must(await query.select("id")).length === 1
  }
  const current = { ...await readNote(target), can_edit: true }
  return NextResponse.json(saved ? current : { error: "Not bu sırada başka biri tarafından değiştirildi", current }, { status: saved ? 200 : 409 })
})

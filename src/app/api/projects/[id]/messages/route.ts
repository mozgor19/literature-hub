import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { requireProject } from "@/lib/access"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"

type Params = { id: string }

// GET — the latest 100 messages, oldest first.
export const GET = route<Params>(async ({ params: { id }, userId }) => {
  await requireProject(userId, id)
  const rows = must(await supabase
    .from("project_messages").select("id, user_id, is_ai, body, created_at")
    .eq("project_id", id).order("created_at", { ascending: false }).limit(100))
  const userIds = [...new Set(rows.map((r) => r.user_id).filter((u): u is string => !!u))]
  const { data: users } = userIds.length > 0
    ? await supabase.from("users").select("id, name, email").in("id", userIds)
    : { data: [] }
  const nameById = new Map((users ?? []).map((u) => [u.id, u.name ?? u.email]))
  return NextResponse.json(rows.reverse().map((r) => ({
    ...r, author: r.user_id ? nameById.get(r.user_id) ?? "?" : "?",
  })))
})

export const POST = route<Params>(async ({ request, params: { id }, userId }) => {
  const body = text((await jsonBody(request)).body, 8000)
  if (!body) throw new ApiError(400, "Mesaj boş olamaz")
  await requireProject(userId, id)
  must(await supabase.from("project_messages").insert({ project_id: id, user_id: userId, body }).select("id"))
  return NextResponse.json({ ok: true }, { status: 201 })
})

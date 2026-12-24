import { NextResponse } from "next/server"
import { requireSharing, visibleSpaces } from "@/lib/access"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"
import { supabase } from "@/lib/supabase"

// GET — the user's groups and the public ones, the user's own first.
export const GET = route(async ({ userId }) => {
  await requireSharing()
  const [spaces, mine] = await Promise.all([
    visibleSpaces(userId).then((visible) => visible
      .select("id, name, description, visibility, created_at, space_members(count), space_articles(count), projects(count)" as string)
      .order("name")),
    supabase.from("space_members").select("space_id, role").eq("user_id", userId),
  ])
  const roleOf = new Map(must(mine).map((m) => [m.space_id, m.role]))
  type Count = Array<{ count: number }>
  const rows = must(spaces) as unknown as Array<{ id: string; space_members: Count; space_articles: Count; projects: Count }>
  return NextResponse.json(rows
    .map(({ space_members, space_articles, projects, ...space }) => ({
      ...space, role: roleOf.get(space.id) ?? null, member_count: space_members[0].count,
      article_count: space_articles[0].count, project_count: projects[0].count,
    }))
    .sort((a, b) => Number(!!b.role) - Number(!!a.role)))
})

// POST { name, description?, visibility? } — whoever creates a group manages it.
export const POST = route(async ({ request, userId }) => {
  await requireSharing()
  const body = await jsonBody(request)
  const name = text(body.name, 200)
  if (!name) throw new ApiError(400, "Grup adı zorunludur")
  const space = must(await supabase.from("spaces").insert({
    name, description: text(body.description, 5000), created_by: userId,
    visibility: body.visibility === "public" ? "public" : "members",
  }).select("id, name").single())
  const { error } = await supabase.from("space_members").insert({ space_id: space.id, user_id: userId, role: "manager" })
  if (error) {
    await supabase.from("spaces").delete().eq("id", space.id)
    must({ data: null, error })
  }
  return NextResponse.json(space, { status: 201 })
})

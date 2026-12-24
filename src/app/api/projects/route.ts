import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { requireSharing, sharingReady, visibleProjects } from "@/lib/access"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"
import { parseProjectSpace, projectError } from "@/lib/projects"

// GET ?space=<id> — the projects the user can see, optionally only those of one group.
export const GET = route(async ({ request, userId }) => {
  const spaceId = new URL(request.url).searchParams.get("space")
  if (spaceId) await requireSharing()
  const columns: string = `*, ${await sharingReady() ? "space:spaces!space_id(id, name)," : ""}
    created_by_user:users!created_by(id, name, email), project_articles(count)`
  let query = (await visibleProjects(userId)).select(columns).order("created_at", { ascending: false })
  if (spaceId) query = query.eq("space_id", spaceId)

  const projects = must(await query) as unknown as Array<{ project_articles?: Array<{ count: number }> }>
  return NextResponse.json(projects.map((p) => ({ ...p, article_count: p.project_articles?.[0]?.count ?? 0 })))
})

// POST { name, description?, goals?, space_id?, visibility? }
export const POST = route(async ({ request, userId }) => {
  const body = await jsonBody(request)
  const name = text(body.name, 200)
  if (!name) throw new ApiError(400, "Proje adı zorunludur")
  const goals = text(body.goals, 5000)

  const { data, error } = await supabase
    .from("projects")
    .insert({
      name, description: text(body.description, 5000), created_by: userId,
      // Only sent when filled in, so creating a project also works before migration 017.
      ...(goals && { goals }),
      ...await parseProjectSpace(body, userId),
    })
    .select("*")
    .single()
  if (error) return projectError(error)

  await supabase.from("activity_log").insert({
    action_type: "project_create",
    actor_id: userId,
    old_value: {},
    new_value: { project_id: data.id, name: data.name, ...(data.visibility === "space" && { restricted: true }) },
  })
  return NextResponse.json(data, { status: 201 })
})

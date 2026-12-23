import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { projectError } from "@/lib/projects"

export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data, error } = await supabase
    .from("projects")
    .select(`*, created_by_user:users!created_by(id, name, email), project_articles(count)`)
    .order("created_at", { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const projects = (data ?? []).map((p) => ({
    ...p,
    article_count: (p.project_articles as Array<{ count: number }>)?.[0]?.count ?? 0,
  }))

  return NextResponse.json(projects)
}

export async function POST(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { name, description, goals } = await request.json()
  if (!name?.trim()) {
    return NextResponse.json({ error: "Proje adı zorunludur" }, { status: 400 })
  }

  const { data, error } = await supabase
    .from("projects")
    .insert({
      name: name.trim(), description: description?.trim() || null, created_by: session.user.id,
      // Only sent when filled in, so creating a project also works before migration 017.
      ...(goals?.trim() && { goals: goals.trim() }),
    })
    .select("*")
    .single()

  if (error) return projectError(error)

  await supabase.from("activity_log").insert({
    action_type: "project_create",
    actor_id: session.user.id,
    old_value: {},
    new_value: { project_id: data.id, name: data.name },
  })

  return NextResponse.json(data, { status: 201 })
}

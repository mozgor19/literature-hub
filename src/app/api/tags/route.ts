import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { escapeLike } from "@/lib/postgrest"

export async function GET(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const q = searchParams.get("q")?.trim()

  let query = supabase.from("tags").select("id, name, article_tags(count)").order("name")
  if (q) query = query.ilike("name", `%${escapeLike(q)}%`)

  const { data, error } = await query.limit(q ? 50 : 1000)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const tags = data as unknown as Array<{ id: string; name: string; article_tags: Array<{ count: number }> }>
  return NextResponse.json(tags.map(({ article_tags, ...tag }) => ({
    ...tag,
    article_count: article_tags[0]?.count ?? 0,
  })))
}

export async function POST(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { name } = await request.json()
  if (!name?.trim()) return NextResponse.json({ error: "Etiket adı zorunludur" }, { status: 400 })

  const { data, error } = await supabase
    .from("tags")
    .upsert({ name: name.trim().toLowerCase() }, { onConflict: "name" })
    .select("*")
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data, { status: 201 })
}

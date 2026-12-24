import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { visibleNames } from "@/lib/access"
import { route } from "@/lib/api"
import { escapeLike } from "@/lib/postgrest"

// GET ?q=<search> — tags with their article count.
export const GET = route(async ({ request, userId }) => {
  const q = new URL(request.url).searchParams.get("q")?.trim()
  return NextResponse.json(await visibleNames("tags", userId, {
    search: q ? `%${escapeLike(q)}%` : undefined, limit: q ? 50 : 1000,
  }))
})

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

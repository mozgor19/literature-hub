import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { escapeLike } from "@/lib/postgrest"

// GET /api/organizations?q=<search>
export async function GET(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const q = searchParams.get("q")?.trim() ?? ""
  // ids=<id,id>: resolve already-selected entries by ID
  const selectedIds = (searchParams.get("ids") ?? "").split(",").filter(Boolean).slice(0, 100)

  let query = supabase
    .from("organizations")
    .select("id, name")
    .order("name")
    .limit(selectedIds.length || 20)

  if (selectedIds.length > 0) query = query.in("id", selectedIds)
  else if (q) query = query.ilike("name", `%${escapeLike(q)}%`)

  const { data: orgs, error } = await query
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!orgs?.length) return NextResponse.json([])

  const ids = orgs.map((o) => o.id)
  const { data: counts } = await supabase
    .from("article_organizations")
    .select("org_id")
    .in("org_id", ids)

  const countMap: Record<string, number> = {}
  ;(counts ?? []).forEach((r) => {
    countMap[r.org_id] = (countMap[r.org_id] ?? 0) + 1
  })

  return NextResponse.json(orgs.map((o) => ({ ...o, article_count: countMap[o.id] ?? 0 })))
}

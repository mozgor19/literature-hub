import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"
import { uniqueSlug } from "@/lib/patents"

export const GET = route(async () => {
  const [domains, links, patents] = await Promise.all([
    supabase.from("patent_domains").select("id, name, slug, description, created_by").order("name"),
    supabase.from("company_domains").select("domain_id"),
    supabase.from("patents").select("domain_id"),
  ])
  const count = (rows: Array<{ domain_id: string }>, id: string) => rows.filter((r) => r.domain_id === id).length
  const [linkRows, patentRows] = [must(links), must(patents)]
  return NextResponse.json(must(domains).map((d) => ({
    ...d,
    company_count: count(linkRows, d.id),
    patent_count: count(patentRows, d.id),
  })))
})

export const POST = route(async ({ request, userId }) => {
  const body = await jsonBody(request)
  const name = text(body.name, 120)
  if (!name) throw new ApiError(400, "Alan adı zorunludur")
  const created = must(await supabase
    .from("patent_domains")
    .insert({ name, slug: await uniqueSlug("patent_domains", name), description: text(body.description), created_by: userId })
    .select("*").single())
  return NextResponse.json(created, { status: 201 })
})

import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { renameDriveFile } from "@/lib/drive"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"
import { removePatentScope } from "@/lib/patents"

type Params = { slug: string }

// GET — a domain with its companies.
export const GET = route<Params>(async ({ params: { slug } }) => {
  const domain = must(await supabase
    .from("patent_domains").select("id, name, slug, description, created_by").eq("slug", slug).single())
  const [links, patents] = await Promise.all([
    supabase.from("company_domains").select("company_id").eq("domain_id", domain.id),
    supabase.from("patents").select("company_id").eq("domain_id", domain.id),
  ])
  const ids = must(links).map((l) => l.company_id)
  const patentRows = must(patents)
  const companies = ids.length > 0
    ? must(await supabase
        .from("patent_companies").select("id, name, slug, logo_url, summary").in("id", ids).order("name"))
    : []
  return NextResponse.json({
    ...domain,
    companies: companies.map((c) => ({
      ...c, patent_count: patentRows.filter((p) => p.company_id === c.id).length,
    })),
  })
})

// PATCH { name?, description? } — shared content, any member may edit. The slug stays, so links keep working.
export const PATCH = route<Params>(async ({ request, params: { slug } }) => {
  const body = await jsonBody(request)
  const name = "name" in body ? text(body.name, 120) : undefined
  if (name === null) throw new ApiError(400, "Alan adı zorunludur")
  const domain = must(await supabase
    .from("patent_domains").select("id, name, drive_folder_id").eq("slug", slug).single())
  must(await supabase
    .from("patent_domains")
    .update({ ...(name && { name }), ...("description" in body && { description: text(body.description) }) })
    .eq("id", domain.id).select("id").single())
  if (name && name !== domain.name && domain.drive_folder_id) {
    await renameDriveFile(domain.drive_folder_id, name)
      .catch((err) => console.error("Patent folder rename failed:", err))
  }
  return NextResponse.json({ ok: true })
})

// DELETE — the domain with its patents and Drive folder; companies are kept.
export const DELETE = route<Params>(async ({ params: { slug }, userId, admin }) => {
  const domain = must(await supabase
    .from("patent_domains").select("id, name, created_by").eq("slug", slug).single())
  const removed = await removePatentScope({ domainId: domain.id }, domain.created_by, { userId, admin })
  await supabase.from("activity_log").insert({
    action_type: "patent_delete", actor_id: userId,
    old_value: { scope: "domain", domain: domain.name, ...removed }, new_value: {},
  })
  return NextResponse.json({ ok: true })
})

import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { must, route } from "@/lib/api"

// GET — a domain with its companies.
export const GET = route<{ slug: string }>(async ({ params: { slug } }) => {
  const domain = must(await supabase
    .from("patent_domains").select("id, name, slug, description").eq("slug", slug).single())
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

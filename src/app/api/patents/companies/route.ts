import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"
import { findCompanyLogo } from "@/lib/company-logo"
import { uniqueSlug } from "@/lib/patents"
import { escapeLike } from "@/lib/postgrest"
import { httpUrl } from "@/lib/url"

// POST { domain_id, name, summary?, logo_url? }
// Without a logo_url, the logo is looked up by name.
// A company that already exists (in another domain) is linked, not duplicated.
export const POST = route(async ({ request, userId }) => {
  const body = await jsonBody(request)
  const name = text(body.name, 200)
  const domainId = text(body.domain_id)
  if (!name || !domainId) throw new ApiError(400, "Şirket adı ve alan zorunludur")
  must(await supabase.from("patent_domains").select("id").eq("id", domainId).single())

  const existing = must(await supabase
    .from("patent_companies").select("id, name, slug").ilike("name", escapeLike(name)).limit(1))
  const company = existing[0] ?? must(await supabase
    .from("patent_companies")
    .insert({
      name, slug: await uniqueSlug("patent_companies", name),
      summary: text(body.summary), logo_url: httpUrl(text(body.logo_url)) ?? await findCompanyLogo(name), created_by: userId,
    })
    .select("id, name, slug").single())

  must(await supabase
    .from("company_domains")
    .upsert({ company_id: company.id, domain_id: domainId }, { onConflict: "company_id,domain_id", ignoreDuplicates: true })
    .select("company_id"))
  return NextResponse.json({ ...company, linked_existing: existing.length > 0 }, { status: 201 })
})

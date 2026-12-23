import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"
import { findCompanyLogo } from "@/lib/company-logo"
import { removePatentScope } from "@/lib/patents"
import { httpUrl } from "@/lib/url"

type Params = { slug: string }

// GET ?domain=<slug> — company page: roadmap, sub-domains and patents in that domain.
export const GET = route<Params>(async ({ request, params: { slug } }) => {
  const domainSlug = new URL(request.url).searchParams.get("domain") ?? ""
  const [domainResult, companyResult] = await Promise.all([
    supabase.from("patent_domains").select("id, name, slug").eq("slug", domainSlug).single(),
    supabase.from("patent_companies")
      .select("id, name, slug, logo_url, summary, roadmap_content, created_by, updated_at").eq("slug", slug).single(),
  ])
  const domain = must(domainResult)
  const company = must(companyResult)
  must(await supabase.from("company_domains").select("company_id")
    .eq("company_id", company.id).eq("domain_id", domain.id).single())

  const [subdomains, patents] = await Promise.all([
    supabase.from("patent_subdomains").select("id, name, description, created_by")
      .eq("company_id", company.id).eq("domain_id", domain.id).order("name"),
    supabase.from("patents").select("*")
      .eq("company_id", company.id).eq("domain_id", domain.id)
      .order("publication_date", { ascending: false, nullsFirst: false }).order("title"),
  ])
  return NextResponse.json({ company, domain, subdomains: must(subdomains), patents: must(patents) })
})

// PATCH { summary?, logo_url?, roadmap_content? } — shared content, any member may edit.
// An empty logo_url means: look the logo up by the company's name.
export const PATCH = route<Params>(async ({ request, params: { slug } }) => {
  const body = await jsonBody(request)
  const logo = text(body.logo_url)
  if (logo && !httpUrl(logo)) throw new ApiError(400, "Logo bağlantısı http:// veya https:// ile başlamalı")
  const company = must(await supabase.from("patent_companies").select("name").eq("slug", slug).single())
  must(await supabase
    .from("patent_companies")
    .update({
      ...("summary" in body && { summary: text(body.summary) }),
      ...("logo_url" in body && { logo_url: logo ?? await findCompanyLogo(company.name) }),
      ...("roadmap_content" in body && { roadmap_content: text(body.roadmap_content, 100_000) }),
      updated_at: new Date().toISOString(),
    })
    .eq("slug", slug).select("id").single())
  return NextResponse.json({ ok: true })
})

// DELETE ?domain=<slug> — remove the company and its patents from one domain.
export const DELETE = route<Params>(async ({ request, params: { slug }, userId, admin }) => {
  const domainSlug = new URL(request.url).searchParams.get("domain") ?? ""
  const [domainResult, companyResult] = await Promise.all([
    supabase.from("patent_domains").select("id, name").eq("slug", domainSlug).single(),
    supabase.from("patent_companies").select("id, name, created_by").eq("slug", slug).single(),
  ])
  const [domain, company] = [must(domainResult), must(companyResult)]
  const removed = await removePatentScope(
    { domainId: domain.id, companyId: company.id }, company.created_by, { userId, admin }
  )
  await supabase.from("activity_log").insert({
    action_type: "patent_delete", actor_id: userId,
    old_value: { scope: "company", company: company.name, domain: domain.name, ...removed }, new_value: {},
  })
  return NextResponse.json({ ok: true })
})

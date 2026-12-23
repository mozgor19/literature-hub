import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"

export const POST = route(async ({ request, userId }) => {
  const body = await jsonBody(request)
  const [name, companyId, domainId] = [text(body.name, 120), text(body.company_id), text(body.domain_id)]
  if (!name || !companyId || !domainId) throw new ApiError(400, "Alt alan adı zorunludur")
  const created = must(await supabase
    .from("patent_subdomains")
    .insert({ name, company_id: companyId, domain_id: domainId, description: text(body.description), created_by: userId })
    .select("*").single())
  return NextResponse.json(created, { status: 201 })
})

import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"

type Params = { id: string }

export const PATCH = route<Params>(async ({ request, params: { id } }) => {
  const name = text((await jsonBody(request)).name, 120)
  if (!name) throw new ApiError(400, "Alt alan adı zorunludur")
  must(await supabase.from("patent_subdomains").update({ name }).eq("id", id).select("id").single())
  return NextResponse.json({ ok: true })
})

// Only an empty sub-domain can be deleted: the foreign key rejects the rest.
export const DELETE = route<Params>(async ({ params: { id }, userId, admin }) => {
  const sub = must(await supabase.from("patent_subdomains").select("created_by").eq("id", id).single())
  if (!admin && sub.created_by !== userId) throw new ApiError(403, "Bu alt alanı silme yetkiniz yok")
  must(await supabase.from("patent_subdomains").delete().eq("id", id).select("id"))
  return NextResponse.json({ ok: true })
})

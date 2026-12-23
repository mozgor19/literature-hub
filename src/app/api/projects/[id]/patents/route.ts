import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, jsonBody, must, route } from "@/lib/api"
import { requireProjectEditor } from "@/lib/projects"

type Params = { id: string }

export const POST = route<Params>(async ({ request, params: { id }, userId, admin }) => {
  const { patent_id } = await jsonBody(request)
  if (typeof patent_id !== "string") throw new ApiError(400, "patent_id zorunludur")
  await requireProjectEditor(id, userId, admin)
  must(await supabase
    .from("project_patents")
    .upsert({ project_id: id, patent_id, added_by: userId }, { onConflict: "project_id,patent_id" })
    .select("patent_id"))
  return NextResponse.json({ ok: true }, { status: 201 })
})

export const DELETE = route<Params>(async ({ request, params: { id }, userId, admin }) => {
  const patentId = new URL(request.url).searchParams.get("patent_id")
  if (!patentId) throw new ApiError(400, "patent_id zorunludur")
  await requireProjectEditor(id, userId, admin)
  must(await supabase.from("project_patents").delete().eq("project_id", id).eq("patent_id", patentId).select("patent_id"))
  return NextResponse.json({ ok: true })
})

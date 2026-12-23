import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"
import { deleteFileFromDrive } from "@/lib/drive"
import { checkSubdomain, patentFields } from "@/lib/patents"

type Params = { id: string }

// PATCH — with `title`: edit (owner or admin). With only `subdomain_id`: move
// between sub-domains (any member, the owner is notified) — same rules as articles.
export const PATCH = route<Params>(async ({ request, params: { id }, userId, admin }) => {
  const body = await jsonBody(request)
  const patent = must(await supabase
    .from("patents").select("id, title, company_id, domain_id, subdomain_id, added_by").eq("id", id).single())

  const editing = "title" in body
  if (editing && !admin && patent.added_by !== userId) {
    throw new ApiError(403, "Bu patenti düzenleme yetkiniz yok")
  }
  const subdomainId = "subdomain_id" in body ? text(body.subdomain_id) : patent.subdomain_id
  await checkSubdomain(subdomainId, patent.company_id, patent.domain_id)

  must(await supabase
    .from("patents")
    .update({
      ...(editing && patentFields(body)),
      subdomain_id: subdomainId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id).select("id").single())

  if (subdomainId !== patent.subdomain_id) {
    await supabase.from("activity_log").insert({
      action_type: "patent_move", actor_id: userId,
      old_value: { patent_id: id, title: patent.title, subdomain_id: patent.subdomain_id },
      new_value: { subdomain_id: subdomainId },
    })
    if (patent.added_by && patent.added_by !== userId) {
      await supabase.from("notifications").insert({ user_id: patent.added_by, type: "patent_moved", actor_id: userId })
    }
  }
  return NextResponse.json({ ok: true })
})

export const DELETE = route<Params>(async ({ params: { id }, userId, admin }) => {
  const patent = must(await supabase
    .from("patents").select("title, patent_number, added_by, drive_file_id").eq("id", id).single())
  if (!admin && patent.added_by !== userId) throw new ApiError(403, "Bu patenti silme yetkiniz yok")

  // Record first: a leftover file is recoverable, a record without its file is not.
  must(await supabase.from("patents").delete().eq("id", id).select("id"))
  if (patent.drive_file_id) {
    await deleteFileFromDrive(patent.drive_file_id)
      .catch((err) => console.error(`Patent file deletion failed (Drive ID: ${patent.drive_file_id}):`, err))
  }
  await supabase.from("activity_log").insert({
    action_type: "patent_delete", actor_id: userId,
    old_value: { title: patent.title, patent_number: patent.patent_number }, new_value: {},
  })
  return NextResponse.json({ ok: true })
})

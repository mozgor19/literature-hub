import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, must, route, text } from "@/lib/api"
import { deleteFileFromDrive, uploadFileToDrive } from "@/lib/drive"
import { checkSubdomain, ensurePatentFolder, patentFields } from "@/lib/patents"
import { ilikeAny } from "@/lib/postgrest"

// GET ?q= — patent search (used when adding patents to a project).
export const GET = route(async ({ request }) => {
  const q = new URL(request.url).searchParams.get("q")?.trim()
  let query = supabase.from("patents").select("id, title, patent_number, inventors").order("title").limit(20)
  if (q) query = query.or(ilikeAny(["title", "patent_number", "inventors", "abstract"], q))
  return NextResponse.json(must(await query))
})

// POST multipart form — the PDF is optional.
export const POST = route(async ({ request, userId }) => {
  const form = await request.formData().catch(() => null)
  if (!form) throw new ApiError(400, "Geçersiz istek")
  const input = Object.fromEntries(form)
  const fields = patentFields(input)
  const [companyId, domainId, subdomainId] =
    [text(input.company_id), text(input.domain_id), text(input.subdomain_id)]
  if (!companyId || !domainId) throw new ApiError(400, "Şirket ve alan zorunludur")
  await checkSubdomain(subdomainId, companyId, domainId)

  // Check before uploading, so a duplicate does not leave a file in Drive.
  if (fields.patent_number) {
    const same = must(await supabase.from("patents").select("id").eq("patent_number", fields.patent_number))
    if (same.length > 0) throw new ApiError(409, "Bu patent numarası zaten kayıtlı")
  }

  const file = form.get("file")
  let uploaded: { fileId: string; webViewLink: string } | null = null
  if (file instanceof File && file.size > 0) {
    if (file.type !== "application/pdf") throw new ApiError(400, "Yalnızca PDF yüklenebilir")
    const folder = await ensurePatentFolder(companyId, domainId)
    uploaded = await uploadFileToDrive(file.name, file.type, Buffer.from(await file.arrayBuffer()), folder)
  }

  const result = await supabase
    .from("patents")
    .insert({
      ...fields, company_id: companyId, domain_id: domainId, subdomain_id: subdomainId,
      drive_file_id: uploaded?.fileId ?? null, drive_web_link: uploaded?.webViewLink ?? null, added_by: userId,
    })
    .select("*").single()
  if (result.error && uploaded) {
    await deleteFileFromDrive(uploaded.fileId).catch((err) => console.error("Patent file cleanup failed:", err))
  }
  const patent = must(result)
  await supabase.from("activity_log").insert({
    action_type: "patent_add", actor_id: userId, old_value: {}, new_value: { patent_id: patent.id, title: patent.title },
  })
  return NextResponse.json(patent, { status: 201 })
})

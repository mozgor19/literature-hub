import { supabase } from "@/lib/supabase"
import { ApiError, must, text } from "@/lib/api"
import { createDriveFolder, deleteFileFromDrive, listDriveFolders } from "@/lib/drive"
import { normalizeTitle } from "@/lib/similarity"
import { httpUrl } from "@/lib/url"

const ROOT_FOLDER_NAME = "Patentler"

/** URL slug: Turkish letters folded, everything else reduced to dashes. */
export function slugify(name: string): string {
  return normalizeTitle(name.replace(/[^\p{L}\p{N}]+/gu, " ")).replace(/[\s_]+/g, "-")
}

/** A slug not used in the table yet ("space", "space-2", ...). */
export async function uniqueSlug(table: "patent_domains" | "patent_companies", name: string): Promise<string> {
  const base = slugify(name) || "kayit"
  const rows = must(await supabase.from(table).select("slug").like("slug", `${base}%`))
  const used = new Set(rows.map((r) => r.slug))
  if (!used.has(base)) return base
  let n = 2
  while (used.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

/**
 * Drive folder for patents of a company in a domain, created on first upload:
 * <root> / Patentler / <domain> / <company>. Article folders are not touched.
 */
export async function ensurePatentFolder(companyId: string, domainId: string): Promise<string> {
  const link = must(await supabase
    .from("company_domains").select("drive_folder_id")
    .eq("company_id", companyId).eq("domain_id", domainId).single())
  if (link.drive_folder_id) return link.drive_folder_id

  const [domainResult, companyResult] = await Promise.all([
    supabase.from("patent_domains").select("name, drive_folder_id").eq("id", domainId).single(),
    supabase.from("patent_companies").select("name").eq("id", companyId).single(),
  ])
  const domain = must(domainResult)
  const company = must(companyResult)

  let domainFolder = domain.drive_folder_id
  if (!domainFolder) {
    const root = process.env.DRIVE_ROOT_FOLDER_ID!
    const patentRoot =
      (await listDriveFolders(root)).find((f) => f.name === ROOT_FOLDER_NAME)?.id ??
      await createDriveFolder(ROOT_FOLDER_NAME, root)
    domainFolder = await createDriveFolder(domain.name, patentRoot)
    must(await supabase.from("patent_domains").update({ drive_folder_id: domainFolder }).eq("id", domainId).select("id"))
  }
  const folder = await createDriveFolder(company.name, domainFolder)
  must(await supabase
    .from("company_domains").update({ drive_folder_id: folder })
    .eq("company_id", companyId).eq("domain_id", domainId).select("company_id"))
  return folder
}

function dateOrNull(value: unknown, label: string): string | null {
  const raw = text(value, 10)
  if (!raw) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) {
    throw new ApiError(400, `${label} geçersiz`)
  }
  return raw
}

/** Validate the editable fields shared by patent create and update. */
export function patentFields(input: Record<string, unknown>) {
  const title = text(input.title, 500)
  if (!title) throw new ApiError(400, "Patent başlığı zorunludur")
  const number = text(input.patent_number, 60)?.replace(/\s+/g, "").toUpperCase() ?? null
  const rawUrl = text(input.external_url)
  const url = httpUrl(rawUrl)
  if (rawUrl && !url) throw new ApiError(400, "Harici bağlantı http:// veya https:// ile başlamalı")
  return {
    title,
    patent_number: number,
    abstract: text(input.abstract, 10_000),
    inventors: text(input.inventors),
    filing_date: dateOrNull(input.filing_date, "Başvuru tarihi"),
    publication_date: dateOrNull(input.publication_date, "Yayın tarihi"),
    // Without a link, point to Google Patents when the number looks like a real one (US1234567B2).
    external_url: url ?? (number && /^[A-Z]{2}\d{4,}[A-Z]?\d*$/.test(number)
      ? `https://patents.google.com/patent/${number}`
      : null),
  }
}

/** Make sure a sub-domain belongs to the given company and domain. */
export async function checkSubdomain(id: string | null, companyId: string, domainId: string): Promise<void> {
  if (!id) return
  const sub = must(await supabase.from("patent_subdomains").select("company_id, domain_id").eq("id", id).single())
  if (sub.company_id !== companyId || sub.domain_id !== domainId) {
    throw new ApiError(400, "Alt alan bu şirkete ait değil")
  }
}

/**
 * Remove a domain, or one company from a domain, with its patents and Drive
 * folder. The company record and its roadmap stay: the company may be active
 * in other domains, and adding it again brings the roadmap back.
 */
export async function removePatentScope(
  { domainId, companyId }: { domainId: string; companyId?: string },
  ownerId: string | null,
  user: { userId: string; admin: boolean }
): Promise<{ patents: number }> {
  const allowed = (addedBy: string | null) => user.admin || addedBy === user.userId
  if (!allowed(ownerId)) throw new ApiError(403, "Yalnızca ekleyen kişi veya admin silebilir")

  const scope = { domain_id: domainId, ...(companyId && { company_id: companyId }) }
  const [patentsResult, linksResult, domainResult] = await Promise.all([
    supabase.from("patents").select("id, added_by, drive_file_id").match(scope),
    supabase.from("company_domains").select("drive_folder_id").match(scope),
    supabase.from("patent_domains").select("drive_folder_id").eq("id", domainId).single(),
  ])
  const patents = must(patentsResult)
  const folders = companyId ? must(linksResult).map((l) => l.drive_folder_id) : [must(domainResult).drive_folder_id]
  if (patents.some((p) => !allowed(p.added_by))) {
    throw new ApiError(403, "İçinde başkalarının eklediği patentler var; yalnızca admin silebilir")
  }

  // Only the patents checked above: one added meanwhile makes the next steps fail instead of vanishing.
  if (patents.length > 0) must(await supabase.from("patents").delete().in("id", patents.map((p) => p.id)).select("id"))
  must(await supabase.from("patent_subdomains").delete().match(scope).select("id"))
  must(await supabase.from("company_domains").delete().match(scope).select("company_id"))
  if (!companyId) must(await supabase.from("patent_domains").delete().eq("id", domainId).select("id"))

  // Records first: a leftover file is recoverable, a record without its file is not.
  for (const id of [...patents.map((p) => p.drive_file_id), ...folders]) {
    if (id) await deleteFileFromDrive(id).catch((err) => console.error(`Patent Drive cleanup failed (${id}):`, err))
  }
  return { patents: patents.length }
}

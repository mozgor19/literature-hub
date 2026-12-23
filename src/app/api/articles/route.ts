import { NextResponse, after } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { uploadFileToDrive, createDriveFolder, deleteFileFromDrive } from "@/lib/drive"
import { enrichAuthors } from "@/lib/author-enrichment"
import { bestLookup, type AuthorDetail } from "@/lib/metadata-lookup"
import { collectSubtreeFieldIds } from "@/lib/fieldActions"
import { upsertNames } from "@/lib/upsert-names"
import { safeExternalUrl } from "@/lib/url"
import { ilikeAny } from "@/lib/postgrest"
import { newArticleRecipients } from "@/lib/subscriptions"

function extractDoi(input: string | null): string | null {
  if (!input) return null
  const value = input.trim()
  const prefixed = value.replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:)/i, "")
  if (/^10\.\d{4,9}\/\S+/i.test(prefixed)) {
    return prefixed.replace(/[.,;:)>\]]+$/, "")
  }
  const match = value.match(/10\.\d{4,9}\/[^\s"'<>]+/i)
  return match ? match[0].replace(/[.,;:)>\]]+$/, "") : null
}

/** Remove the PDF uploaded in this same request when its record can't be saved. */
async function removeUploadedFile(fileId: string): Promise<void> {
  try {
    await deleteFileFromDrive(fileId)
  } catch (err) {
    console.error(`Uploaded file cleanup failed (Drive ID: ${fileId}):`, err)
  }
}

export async function GET(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const fieldId = searchParams.get("field_id")
  const tagIds = searchParams.get("tags")?.split(",").filter(Boolean) ?? []
  const authorIds = searchParams.get("authors")?.split(",").filter(Boolean) ?? []
  const orgIds = searchParams.get("orgs")?.split(",").filter(Boolean) ?? []
  const yearMin = searchParams.get("year_min") ? Number(searchParams.get("year_min")) : null
  const yearMax = searchParams.get("year_max") ? Number(searchParams.get("year_max")) : null
  const q = searchParams.get("q")?.trim()
  const mine = searchParams.get("mine") === "1"
  const readStatusFilter = searchParams.get("read_status") ?? "" // "reading" | "read" | "unread" | ""
  const sort = searchParams.get("sort") ?? "added_at_desc"
  const page = Math.max(1, Number(searchParams.get("page") ?? 1))
  const limit = Math.min(100, Math.max(10, Number(searchParams.get("limit") ?? 25)))
  const offset = (page - 1) * limit

  // Tag AND filter: intersect article IDs for each selected tag (all in parallel)
  let tagFilteredIds: string[] | null = null
  if (tagIds.length > 0) {
    const tagResults = await Promise.all(
      tagIds.map((tagId) =>
        supabase.from("article_tags").select("article_id").eq("tag_id", tagId)
      )
    )
    const sets = tagResults.map((r) => new Set((r.data ?? []).map((t) => t.article_id)))
    tagFilteredIds = [...sets.reduce((a, b) => new Set([...a].filter((x) => b.has(x))), sets[0] ?? new Set<string>())]
  }

  // Author AND filter: same intersection semantics as tags
  let authorFilteredIds: string[] | null = null
  if (authorIds.length > 0) {
    const authorResults = await Promise.all(
      authorIds.map((authorId) =>
        supabase.from("article_authors").select("article_id").eq("author_id", authorId)
      )
    )
    const sets = authorResults.map((r) => new Set((r.data ?? []).map((t) => t.article_id)))
    authorFilteredIds = [...sets.reduce((a, b) => new Set([...a].filter((x) => b.has(x))), sets[0] ?? new Set<string>())]
  }

  // Org AND filter
  let orgFilteredIds: string[] | null = null
  if (orgIds.length > 0) {
    const orgResults = await Promise.all(
      orgIds.map((orgId) =>
        supabase.from("article_organizations").select("article_id").eq("org_id", orgId)
      )
    )
    const sets = orgResults.map((r) => new Set((r.data ?? []).map((t) => t.article_id)))
    orgFilteredIds = [...sets.reduce((a, b) => new Set([...a].filter((x) => b.has(x))), sets[0] ?? new Set<string>())]
  }

  // Field filter: include all descendants at any depth, unless `direct=1`
  let fieldIds: string[] | null = null
  if (fieldId) {
    fieldIds = searchParams.get("direct") === "1" ? [fieldId] : await collectSubtreeFieldIds(fieldId)
  }

  const sortMap: Record<string, { column: string; ascending: boolean; nullsFirst?: boolean }> = {
    added_at_desc:        { column: "added_at", ascending: false },
    added_at_asc:         { column: "added_at", ascending: true },
    citation_count_desc:  { column: "citation_count", ascending: false, nullsFirst: false },
    citation_count_asc:   { column: "citation_count", ascending: true, nullsFirst: false },
    year_desc:            { column: "year", ascending: false, nullsFirst: false },
    year_asc:             { column: "year", ascending: true, nullsFirst: false },
  }
  const { column: sortCol, ascending: sortAsc, nullsFirst } = sortMap[sort] ?? sortMap["added_at_desc"]

  let query = supabase
    .from("articles")
    .select(
      `id, title, authors, year, source_url, notes, git_repo_url, drive_web_link, drive_folder_path, field_id, added_at, added_by,
      citation_count, citation_count_source, citation_count_updated_at,
      field:fields!field_id(id, name, parent_id),
      article_tags(tag_id, tags(id, name)),
      added_by_user:users!added_by(id, name, email)`,
      { count: "exact" }
    )
    .order(sortCol, { ascending: sortAsc, nullsFirst: nullsFirst ?? undefined })
    .order("id") // tie-breaker: keeps paging stable when sort values are equal
    .range(offset, offset + limit - 1)

  if (fieldIds) query = query.in("field_id", fieldIds)
  if (tagFilteredIds !== null) {
    query = query.in(
      "id",
      tagFilteredIds.length > 0 ? tagFilteredIds : ["00000000-0000-0000-0000-000000000000"]
    )
  }
  if (authorFilteredIds !== null) {
    query = query.in(
      "id",
      authorFilteredIds.length > 0 ? authorFilteredIds : ["00000000-0000-0000-0000-000000000000"]
    )
  }
  if (orgFilteredIds !== null) {
    query = query.in(
      "id",
      orgFilteredIds.length > 0 ? orgFilteredIds : ["00000000-0000-0000-0000-000000000000"]
    )
  }
  if (yearMin !== null) query = query.gte("year", yearMin)
  if (yearMax !== null) query = query.lte("year", yearMax)
  if (mine) query = query.eq("added_by", session.user.id)
  if (q) query = query.or(ilikeAny(["title", "authors", "abstract"], q))

  // Read-status filter — scoped strictly to requesting user
  if (readStatusFilter === "reading" || readStatusFilter === "read") {
    const { data: rsData } = await supabase
      .from("article_read_status")
      .select("article_id")
      .eq("user_id", session.user.id)
      .eq("status", readStatusFilter)
    const ids = (rsData ?? []).map((r) => r.article_id)
    query = query.in("id", ids.length > 0 ? ids : ["00000000-0000-0000-0000-000000000000"])
  } else if (readStatusFilter === "unread") {
    const { data: rsData } = await supabase
      .from("article_read_status")
      .select("article_id")
      .eq("user_id", session.user.id)
    const readIds = (rsData ?? []).map((r) => r.article_id)
    if (readIds.length > 0) {
      query = query.not("id", "in", `(${readIds.join(",")})`)
    }
    // If readIds is empty, all articles are unread — no extra filter needed
  }

  // The status counters don't depend on the page contents: fetch them alongside.
  const [{ data, error, count }, totalArticlesResult, allReadStatusResult] = await Promise.all([
    query,
    supabase.from("articles").select("id", { count: "exact", head: true }),
    supabase.from("article_read_status").select("status").eq("user_id", session.user.id),
  ])
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  // Fetch project counts, comment counts, normalized authors, and orgs in parallel
  const articleIds = (data ?? []).map((a) => a.id)
  const projectCountMap: Record<string, number> = {}
  const commentCountMap: Record<string, number> = {}
  const authorMap: Record<string, Array<{ id: string; name: string; profile_url: string | null }>> = {}
  const orgMap: Record<string, Array<{ id: string; name: string }>> = {}
  const readStatusMap: Record<string, "reading" | "read"> = {}
  if (articleIds.length > 0) {
    const [pcResult, ccResult, aaResult, aoResult, rsResult] = await Promise.all([
      supabase.from("project_articles").select("article_id").in("article_id", articleIds),
      supabase.from("comments").select("article_id").in("article_id", articleIds).eq("is_deleted", false),
      supabase
        .from("article_authors")
        .select("article_id, position, author:authors!author_id(id, name, profile_url)")
        .in("article_id", articleIds)
        .order("position"),
      supabase
        .from("article_organizations")
        .select("article_id, org:organizations!org_id(id, name)")
        .in("article_id", articleIds),
      supabase
        .from("article_read_status")
        .select("article_id, status")
        .eq("user_id", session.user.id)
        .in("article_id", articleIds),
    ])
    ;(pcResult.data ?? []).forEach((row) => {
      projectCountMap[row.article_id] = (projectCountMap[row.article_id] ?? 0) + 1
    })
    ;(ccResult.data ?? []).forEach((row) => {
      commentCountMap[row.article_id] = (commentCountMap[row.article_id] ?? 0) + 1
    })
    ;(aaResult.data ?? []).forEach((row) => {
      const a = row.author as { id: string; name: string; profile_url: string | null } | null
      if (!a) return
      if (!authorMap[row.article_id]) authorMap[row.article_id] = []
      authorMap[row.article_id].push({ id: a.id, name: a.name, profile_url: a.profile_url ?? null })
    })
    ;(aoResult.data ?? []).forEach((row) => {
      const o = row.org as { id: string; name: string } | null
      if (!o) return
      if (!orgMap[row.article_id]) orgMap[row.article_id] = []
      orgMap[row.article_id].push({ id: o.id, name: o.name })
    })
    ;(rsResult.data ?? []).forEach((row) => {
      readStatusMap[row.article_id] = row.status as "reading" | "read"
    })
  }

  const articles = (data ?? []).map((a) => ({
    ...a,
    tags: (a.article_tags ?? []).map((at: { tags: unknown }) => at.tags).filter(Boolean),
    project_count: projectCountMap[a.id] ?? 0,
    comment_count: commentCountMap[a.id] ?? 0,
    normalized_authors: authorMap[a.id] ?? [],
    organizations: orgMap[a.id] ?? [],
    my_read_status: (readStatusMap[a.id] ?? "unread") as "unread" | "reading" | "read",
  }))

  const readingCount = (allReadStatusResult.data ?? []).filter((row) => row.status === "reading").length
  const readCount = (allReadStatusResult.data ?? []).filter((row) => row.status === "read").length
  const articleCount = totalArticlesResult.count ?? 0
  const readStatusCounts = {
    unread: Math.max(0, articleCount - readingCount - readCount),
    reading: readingCount,
    read: readCount,
  }

  return NextResponse.json({
    articles,
    total: count ?? 0,
    page,
    limit,
    read_status_counts: readStatusCounts,
  })
}

export async function POST(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const formData = await request.formData()
  const file = formData.get("file") as File | null
  const title = formData.get("title") as string
  const year = formData.get("year") ? Number(formData.get("year")) : null
  const abstract = (formData.get("abstract") as string) || null
  const source_url = safeExternalUrl(formData.get("source_url") as string | null)
  const notes = (formData.get("notes") as string) || null
  const field_id = formData.get("field_id") as string
  const tagIds = JSON.parse((formData.get("tag_ids") as string) || "[]") as string[]
  const newTagNames = JSON.parse((formData.get("new_tags") as string) || "[]") as string[]
  const existingAuthorIds = JSON.parse((formData.get("author_ids") as string) || "[]") as string[]
  const newAuthorNames = JSON.parse((formData.get("new_authors") as string) || "[]") as string[]
  const existingOrgIds = JSON.parse((formData.get("org_ids") as string) || "[]") as string[]
  const newOrgNames = JSON.parse((formData.get("new_orgs") as string) || "[]") as string[]
  const authorDetails = JSON.parse((formData.get("author_details") as string) || "[]") as AuthorDetail[]
  const git_repo_url_raw = (formData.get("git_repo_url") as string | null)?.trim() || null
  // Light server-side URL validation
  const git_repo_url =
    git_repo_url_raw && /^https?:\/\/.+/.test(git_repo_url_raw) ? git_repo_url_raw : null

  if (!title?.trim() || !field_id) {
    return NextResponse.json({ error: "Başlık ve alan zorunludur" }, { status: 400 })
  }
  if (existingAuthorIds.length === 0 && newAuthorNames.length === 0) {
    return NextResponse.json({ error: "En az bir yazar ekleyin" }, { status: 400 })
  }
  if (!file) {
    return NextResponse.json({ error: "PDF dosyası zorunludur" }, { status: 400 })
  }

  // Fetch field + its parent in ONE query (eliminates the duplicate parent query)
  type FieldRow = {
    id: string
    name: string
    parent_id: string | null
    drive_folder_id: string | null
    parent_field: { id: string; name: string; drive_folder_id: string | null } | null
  }
  const { data: field } = await supabase
    .from("fields")
    .select(
      `id, name, parent_id, drive_folder_id,
      parent_field:fields!parent_id(id, name, drive_folder_id)`
    )
    .eq("id", field_id)
    .single() as { data: FieldRow | null }

  if (!field) return NextResponse.json({ error: "Alan bulunamadı" }, { status: 404 })

  const parentField = field.parent_field
  const parentName = parentField?.name ?? null
  const driveFolderPath = parentName ? `${parentName} / ${field.name}` : field.name

  // Ensure field has a Drive folder; create it (and parent folder) if missing
  let driveFolderId = field.drive_folder_id
  if (!driveFolderId) {
    let driveParentId = process.env.DRIVE_ROOT_FOLDER_ID!

    if (field.parent_id && parentField) {
      if (!parentField.drive_folder_id) {
        const newParentId = await createDriveFolder(parentName ?? field.name, process.env.DRIVE_ROOT_FOLDER_ID!)
        await supabase.from("fields").update({ drive_folder_id: newParentId }).eq("id", field.parent_id)
        driveParentId = newParentId
      } else {
        driveParentId = parentField.drive_folder_id
      }
    }

    try {
      driveFolderId = await createDriveFolder(field.name, driveParentId)
      await supabase.from("fields").update({ drive_folder_id: driveFolderId }).eq("id", field_id)
    } catch (err) {
      console.error("Drive folder creation failed:", err)
      return NextResponse.json({ error: "Drive klasörü oluşturulamadı" }, { status: 500 })
    }
  }

  // Upload PDF to Drive
  let driveFileId: string
  let driveWebLink: string
  try {
    const buffer = Buffer.from(await file.arrayBuffer())
    const result = await uploadFileToDrive(
      file.name || `${title}.pdf`,
      file.type || "application/pdf",
      buffer,
      driveFolderId
    )
    driveFileId = result.fileId
    driveWebLink = result.webViewLink
  } catch (err) {
    console.error("Drive upload failed:", err)
    return NextResponse.json({ error: "Drive dosyası yüklenemedi" }, { status: 500 })
  }

  // Upsert new tags
  let allTagIds = [...tagIds]
  if (newTagNames.length > 0) {
    try {
      const created = await upsertNames("tags", newTagNames, (n) => n.toLowerCase())
      allTagIds = [...new Set([...allTagIds, ...created])]
    } catch (err) {
      await removeUploadedFile(driveFileId)
      return NextResponse.json({ error: `Etiketler oluşturulamadı: ${String(err)}` }, { status: 500 })
    }
  }

  // Upsert new authors and collect all author IDs in position order
  let allAuthorIds = [...existingAuthorIds]
  if (newAuthorNames.length > 0) {
    try {
      // Preserve the order submitted by the client: existing first, then new
      allAuthorIds = [...new Set([...allAuthorIds, ...await upsertNames("authors", newAuthorNames)])]
    } catch (err) {
      await removeUploadedFile(driveFileId)
      return NextResponse.json({ error: `Yazarlar kaydedilemedi: ${String(err)}` }, { status: 500 })
    }
  }

  // Derive the free-text authors string (reading order) for backward compat + display
  const { data: authorRows } = await supabase
    .from("authors")
    .select("id, name")
    .in("id", allAuthorIds)
  const authorNameById = Object.fromEntries((authorRows ?? []).map((a) => [a.id, a.name]))
  const authorsText = allAuthorIds.map((id) => authorNameById[id] ?? "").filter(Boolean).join(", ")

  // Insert article row
  const { data: article, error: articleErr } = await supabase
    .from("articles")
    .insert({
      title: title.trim(),
      authors: authorsText,
      year,
      abstract: abstract || null,
      source_url: source_url || null,
      notes: notes || null,
      git_repo_url,
      field_id,
      drive_file_id: driveFileId,
      drive_web_link: driveWebLink,
      drive_folder_path: driveFolderPath,
      added_by: session.user.id,
    })
    .select("*")
    .single()

  if (articleErr) {
    await removeUploadedFile(driveFileId)
    return NextResponse.json({ error: `Makale kaydedilemedi: ${articleErr.message}` }, { status: 500 })
  }

  // Link authors to article (position = index in allAuthorIds)
  if (allAuthorIds.length > 0) {
    await supabase.from("article_authors").upsert(
      allAuthorIds.map((authorId, position) => ({ article_id: article.id, author_id: authorId, position })),
      { onConflict: "article_id,author_id" }
    )
  }

  // Insert tag links
  if (allTagIds.length > 0) {
    await supabase
      .from("article_tags")
      .upsert(
        allTagIds.map((tagId) => ({ article_id: article.id, tag_id: tagId })),
        { onConflict: "article_id,tag_id" }
      )
  }

  // Upsert organizations and link to article
  let allOrgIds = [...existingOrgIds]
  if (newOrgNames.length > 0) {
    try {
      allOrgIds = [...new Set([...allOrgIds, ...await upsertNames("organizations", newOrgNames)])]
    } catch (err) {
      console.error("Organization upsert failed (non-fatal):", err)
    }
  }
  if (allOrgIds.length > 0) {
    await supabase
      .from("article_organizations")
      .upsert(
        allOrgIds.map((orgId) => ({ article_id: article.id, org_id: orgId })),
        { onConflict: "article_id,org_id" }
      )
  }

  // Log article creation
  await supabase.from("activity_log").insert({
    action_type: "article_add",
    actor_id: session.user.id,
    article_id: article.id,
    old_value: {},
    new_value: { title: article.title, field_id: article.field_id },
  })

  // Enrich authors with ORCID/external IDs from lookup metadata (best-effort)
  let authorWarnings: string[] = []
  let enrichmentAuthorDetails = authorDetails
  if (enrichmentAuthorDetails.length === 0 && source_url) {
    try {
      const lookup = await bestLookup({ doi: extractDoi(source_url), titleHint: title.trim() })
      enrichmentAuthorDetails = lookup?.authorDetails ?? []
    } catch (err) {
      console.error("Author metadata lookup failed (non-fatal):", err)
    }
  }

  if (enrichmentAuthorDetails.length > 0 && allAuthorIds.length > 0) {
    try {
      const enrichment = await enrichAuthors(allAuthorIds, enrichmentAuthorDetails)
      authorWarnings = enrichment.unverifiedNames
    } catch (err) {
      console.error("Author enrichment failed (non-fatal):", err)
    }
  }

  // Notify the other users after the response is sent (best-effort)
  after(async () => {
    try {
      const recipients = await newArticleRecipients({
        actorId: session.user.id,
        fieldId: field_id,
        tagIds: allTagIds,
        authorIds: allAuthorIds,
      })
      if (recipients.length > 0) {
        await supabase.from("notifications").insert(
          recipients.map((userId) => ({
            user_id: userId,
            type: "new_article",
            actor_id: session.user.id,
            article_id: article.id,
          }))
        )
      }
    } catch (err) {
      console.error("New-article notifications failed (non-fatal):", err)
    }
  })

  return NextResponse.json({ ...article, authorWarnings }, { status: 201 })
}

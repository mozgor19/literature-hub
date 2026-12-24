import { randomUUID } from "node:crypto"
import { NextResponse, after } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { enrichAuthors } from "@/lib/author-enrichment"
import { bestLookup, type AuthorDetail } from "@/lib/metadata-lookup"
import { getSubtreeFieldIds } from "@/lib/fields-cache"
import { refreshStaleCitations, type CitedArticle } from "@/lib/citations"
import { storeMissingReferences } from "@/lib/stored-references"
import { upsertNames } from "@/lib/upsert-names"
import { safeExternalUrl } from "@/lib/url"
import { ilikeAny } from "@/lib/postgrest"
import { pick } from "@/lib/utils"
import type { DBArticle, Visibility } from "@/types/database"
import { newArticleRecipients } from "@/lib/subscriptions"
import { ApiError } from "@/lib/api"
import { NO_ID, readStatuses, requireSharing, visibleArticles } from "@/lib/access"
import { requireSpace } from "@/lib/spaces"
import { notifyShared, parseSharing, saveAudience, type Sharing } from "@/lib/sharing"
import { fieldPlace, privatePlace, removePdf, storePdf, type StoredAt } from "@/lib/storage"

/** A list row as the database returns it, before flattening. */
/** What the list needs of an article; the abstract and the file's place in Drive stay on the server. */
const LIST_COLUMNS = [
  "id", "title", "authors", "year", "source_url", "notes", "git_repo_url", "drive_web_link", "drive_folder_path",
  "field", "field_id", "added_at", "added_by", "added_by_user", "visibility",
  "citation_count", "citation_count_source", "citation_count_updated_at",
] as const

interface ArticleRow extends CitedArticle, Omit<DBArticle, keyof CitedArticle> {
  visibility?: Visibility
  field: { id: string; name: string; parent_id: string | null } | null
  added_by_user: { id: string; name: string | null; email: string } | null
  article_tags: Array<{ tags: { id: string; name: string } | null }>
  article_authors: Array<{ position: number; author: { id: string; name: string; profile_url: string | null } | null }>
  article_organizations: Array<{ org: { id: string; name: string } | null }>
  article_read_status: Array<{ status: "reading" | "read" }>
  project_articles: Array<{ count: number }>
  comments: Array<{ count: number }>
}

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
async function removeUploadedFile(file: StoredAt): Promise<void> {
  try {
    await removePdf(file)
  } catch (err) {
    console.error(`Uploaded file cleanup failed (Drive ID: ${file.drive_file_id}):`, err)
  }
}

/** IDs of the articles linked to every one of the given rows (AND semantics). */
async function linkedToAll(
  table: "article_tags" | "article_authors" | "article_organizations",
  column: "tag_id" | "author_id" | "org_id",
  ids: string[]
): Promise<string[] | null> {
  if (ids.length === 0) return null
  const { data, error } = await supabase
    .from(table).select(`article_id, linked:${column}`).in(column, ids) as unknown as {
      data: Array<{ article_id: string; linked: string }> | null
      error: { message: string } | null
    }
  if (error) throw new Error(error.message)
  const linked = new Map<string, Set<string>>()
  for (const row of data ?? []) {
    linked.set(row.article_id, (linked.get(row.article_id) ?? new Set()).add(row.linked))
  }
  const wanted = new Set(ids).size
  return [...linked].filter(([, set]) => set.size === wanted).map(([id]) => id)
}

export async function GET(request: Request) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const userId = session.user.id

  const { searchParams } = new URL(request.url)
  const list = (key: string) => searchParams.get(key)?.split(",").filter(Boolean) ?? []
  const number = (key: string) => (searchParams.get(key) ? Number(searchParams.get(key)) : null)
  const fieldId = searchParams.get("field_id")
  const yearMin = number("year_min")
  const yearMax = number("year_max")
  const q = searchParams.get("q")?.trim()
  const mine = searchParams.get("mine") === "1"
  const readStatusFilter = searchParams.get("read_status") ?? "" // "reading" | "read" | "unread" | ""
  const sort = searchParams.get("sort") ?? "added_at_desc"
  const page = Math.max(1, Number(searchParams.get("page") ?? 1))
  const limit = Math.min(100, Math.max(10, Number(searchParams.get("limit") ?? 25)))
  const offset = (page - 1) * limit

  const sortMap: Record<string, { column: string; ascending: boolean; nullsFirst?: boolean }> = {
    added_at_desc:        { column: "added_at", ascending: false },
    added_at_asc:         { column: "added_at", ascending: true },
    citation_count_desc:  { column: "citation_count", ascending: false, nullsFirst: false },
    citation_count_asc:   { column: "citation_count", ascending: true, nullsFirst: false },
    year_desc:            { column: "year", ascending: false, nullsFirst: false },
    year_asc:             { column: "year", ascending: true, nullsFirst: false },
  }
  const { column: sortCol, ascending: sortAsc, nullsFirst } = sortMap[sort] ?? sortMap["added_at_desc"]

  try {
    // Every round trip to the database costs, so all lookups the main query
    // depends on run together, and the main query embeds everything a row shows.
    const visible = await visibleArticles(userId)
    const spaceId = searchParams.get("space")
    const visibility = searchParams.get("visibility")
    if (spaceId || visibility) {
      await requireSharing()
      if (spaceId) await requireSpace(spaceId, userId)
    }
    const readStatusPromise = readStatuses(userId)
    const totalPromise = visible
      .select("id", { count: "exact", head: true })
      .then(({ count }) => count ?? 0)
    const [tagged, authored, affiliated, fieldIds, filterStatuses] = await Promise.all([
      linkedToAll("article_tags", "tag_id", list("tags")),
      linkedToAll("article_authors", "author_id", list("authors")),
      linkedToAll("article_organizations", "org_id", list("orgs")),
      // All descendants at any depth, unless `direct=1`
      fieldId
        ? searchParams.get("direct") === "1" ? [fieldId] : getSubtreeFieldIds(fieldId)
        : null,
      readStatusFilter ? readStatusPromise : [],
    ])

    const columns: string = `
      *, ${spaceId ? "space_articles!inner(space_id)," : ""}
      field:fields!field_id(id, name, parent_id),
      article_tags(tag_id, tags(id, name)),
      added_by_user:users!added_by(id, name, email),
      article_authors(position, author:authors!author_id(id, name, profile_url)),
      article_organizations(org:organizations!org_id(id, name)),
      article_read_status(status),
      project_articles(count),
      comments(count)`
    let query = visible.select(columns, { count: "exact" })
      .eq("article_read_status.user_id", userId)
      .eq("comments.is_deleted", false)
      .order(sortCol, { ascending: sortAsc, nullsFirst: nullsFirst ?? undefined })
      .order("id") // tie-breaker: keeps paging stable when sort values are equal
      .range(offset, offset + limit - 1)

    if (spaceId) query = query.eq("space_articles.space_id", spaceId)
    if (visibility === "public" || visibility === "restricted") query = query.eq("visibility", visibility)
    if (fieldIds) query = query.in("field_id", fieldIds)
    for (const ids of [tagged, authored, affiliated]) {
      if (ids) query = query.in("id", ids.length > 0 ? ids : [NO_ID])
    }
    if (yearMin !== null) query = query.gte("year", yearMin)
    if (yearMax !== null) query = query.lte("year", yearMax)
    if (mine) query = query.eq("added_by", userId)
    if (q) query = query.or(ilikeAny(["title", "authors", "abstract"], q))

    // Read-status filter — scoped strictly to requesting user
    if (readStatusFilter === "reading" || readStatusFilter === "read") {
      const ids = filterStatuses.filter((r) => r.status === readStatusFilter).map((r) => r.article_id)
      query = query.in("id", ids.length > 0 ? ids : [NO_ID])
    } else if (readStatusFilter === "unread" && filterStatuses.length > 0) {
      query = query.not("id", "in", `(${filterStatuses.map((r) => r.article_id).join(",")})`)
    }

    const [{ data, error, count }, articleCount, statuses] = await Promise.all([
      query, totalPromise, readStatusPromise,
    ])
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const articles = ((data ?? []) as unknown as ArticleRow[]).map((row) => {
      const { article_authors, article_organizations, article_read_status, project_articles, comments } = row
      return {
        ...pick(row, LIST_COLUMNS),
        article_tags: row.article_tags,
        tags: row.article_tags.map((at) => at.tags).filter(Boolean),
        project_count: project_articles[0]?.count ?? 0,
        comment_count: comments[0]?.count ?? 0,
        normalized_authors: article_authors
          .sort((a, b) => a.position - b.position).map((a) => a.author).filter(Boolean),
        organizations: article_organizations.map((o) => o.org).filter(Boolean),
        my_read_status: article_read_status[0]?.status ?? "unread",
      }
    })

    // Missing or old citation counts are filled in after the answer is sent.
    after(() => refreshStaleCitations(articles))
    after(() => storeMissingReferences(articles))

    const reading = statuses.filter((row) => row.status === "reading").length
    const read = statuses.filter((row) => row.status === "read").length
    return NextResponse.json({
      articles,
      total: count ?? 0,
      page,
      limit,
      read_status_counts: { unread: Math.max(0, articleCount - reading - read), reading, read },
    })
  } catch (err) {
    if (err instanceof ApiError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error("Article list failed:", err)
    return NextResponse.json({ error: "Makaleler yüklenemedi" }, { status: 500 })
  }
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

  // Who may see it decides where the file goes, so this comes before the upload.
  const id = randomUUID()
  let sharing: Sharing
  let stored: StoredAt
  let driveFolderPath: string
  try {
    sharing = await parseSharing({
      visibility: formData.get("visibility") ?? undefined,
      user_ids: JSON.parse((formData.get("share_user_ids") as string) || "[]"),
      space_ids: JSON.parse((formData.get("space_ids") as string) || "[]"),
    }, session.user.id)
    const field = await fieldPlace(field_id)
    driveFolderPath = field.path
    const place = sharing.visibility === "public" ? field : await privatePlace(session.user.id, sharing.spaceIds)
    stored = await storePdf(id, file.name || `${title}.pdf`, Buffer.from(await file.arrayBuffer()), place)
  } catch (err) {
    if (err instanceof ApiError) return NextResponse.json({ error: err.message }, { status: err.status })
    console.error("Drive upload failed:", err)
    return NextResponse.json({ error: "Drive dosyası yüklenemedi" }, { status: 500 })
  }
  const isPublic = sharing.visibility === "public"

  // Upsert new tags
  let allTagIds = [...tagIds]
  if (newTagNames.length > 0) {
    try {
      const created = await upsertNames("tags", newTagNames, (n) => n.toLowerCase())
      allTagIds = [...new Set([...allTagIds, ...created])]
    } catch (err) {
      await removeUploadedFile(stored)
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
      await removeUploadedFile(stored)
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
      id,
      title: title.trim(),
      authors: authorsText,
      year,
      abstract: abstract || null,
      source_url: source_url || null,
      notes: notes || null,
      git_repo_url,
      field_id,
      drive_file_id: stored.drive_file_id,
      drive_web_link: stored.drive_web_link,
      // Only sent when they differ from the defaults, so adding also works before migration 019.
      ...(!isPublic && { visibility: sharing.visibility, storage: stored.storage, drive_user_id: stored.drive_user_id }),
      drive_folder_path: driveFolderPath,
      added_by: session.user.id,
    })
    .select("*")
    .single()

  if (articleErr) {
    await removeUploadedFile(stored)
    return NextResponse.json({ error: `Makale kaydedilemedi: ${articleErr.message}` }, { status: 500 })
  }

  if (!isPublic || sharing.spaceIds.length > 0) {
    try {
      await saveAudience(id, sharing, session.user.id)
    } catch (err) {
      console.error("Saving the audience failed:", err)
      await supabase.from("articles").delete().eq("id", id)
      await removeUploadedFile(stored)
      return NextResponse.json({ error: "Paylaşım kaydedilemedi, makale eklenmedi. Lütfen yeniden deneyin" }, { status: 500 })
    }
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
    new_value: { title: article.title, field_id: article.field_id, ...(!isPublic && { restricted: true }) },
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

  after(() => storeMissingReferences([article]))

  // Notify the other users after the response is sent (best-effort)
  after(async () => {
    try {
      // The people chosen by name are told so, whatever they subscribed to.
      await notifyShared(id, session.user.id, sharing.userIds)
      const recipients = await newArticleRecipients({
        articleId: id,
        actorId: session.user.id,
        fieldId: field_id,
        tagIds: allTagIds,
        authorIds: allAuthorIds,
      }).then((ids) => ids.filter((userId) => !sharing.userIds.includes(userId)))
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

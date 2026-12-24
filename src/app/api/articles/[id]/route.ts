import { NextResponse, after } from "next/server"
import { storeMissingReferences } from "@/lib/stored-references"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { createUserScopedClient } from "@/lib/supabase-user"
import { deleteFileFromDrive } from "@/lib/drive"
import { visibleArticles } from "@/lib/access"
import { removePdf } from "@/lib/storage"
import { upsertNames } from "@/lib/upsert-names"
import { isAdmin } from "@/lib/permissions"
import { revalidateFields } from "@/lib/cache"
import { safeExternalUrl } from "@/lib/url"

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const { data, error } = await (await visibleArticles(session.user.id))
    .select(
      `*, field:fields!field_id(*), article_tags(tag_id, tags(id, name)), added_by_user:users!added_by(id, name, email)`
    )
    .eq("id", id)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 404 })

  return NextResponse.json({
    ...data,
    tags: (data.article_tags ?? []).map((at: { tags: unknown }) => at.tags).filter(Boolean),
  })
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params
  const { data: article } = await (await visibleArticles(session.user.id)).select("id, added_by, source_url").eq("id", id).maybeSingle()
  if (!article) return NextResponse.json({ error: "Makale bulunamadı" }, { status: 404 })

  const canEdit = isAdmin(session.user.email) || article.added_by === session.user.id
  if (!canEdit) return NextResponse.json({ error: "Bu makaleyi düzenleme yetkiniz yok" }, { status: 403 })

  const body = await request.json() as {
    title?: string; year?: number | null; abstract?: string | null
    source_url?: string | null; notes?: string | null; git_repo_url?: string | null
    author_ids?: string[]; new_author_names?: string[]
    tag_ids?: string[]; new_tags?: string[]
  }

  type ArticleUpdate = { title?: string; year?: number | null; abstract?: string | null; source_url?: string | null; notes?: string | null; git_repo_url?: string | null; authors?: string; authors_needs_review?: boolean; citation_count?: null; citation_count_source?: null; citation_count_updated_at?: null }
  const updates: ArticleUpdate = {}
  if (body.title !== undefined) {
    if (!body.title?.trim()) return NextResponse.json({ error: "Başlık boş olamaz" }, { status: 400 })
    updates.title = body.title.trim()
  }
  if (body.year !== undefined) updates.year = body.year ?? null
  if (body.abstract !== undefined) updates.abstract = body.abstract?.trim() || null
  if (body.source_url !== undefined) updates.source_url = safeExternalUrl(body.source_url)
  if (updates.source_url !== undefined && updates.source_url !== article.source_url) {
    // The stored count (and its source) belongs to the previous link.
    updates.citation_count = null
    updates.citation_count_source = null
    updates.citation_count_updated_at = null
  }
  if (body.notes !== undefined) updates.notes = body.notes?.trim() || null
  if (body.git_repo_url !== undefined) {
    const raw = body.git_repo_url?.trim()
    updates.git_repo_url = raw && /^https?:\/\/.+/.test(raw) ? raw : null
  }

  // Author update: replace normalized authors
  if (body.author_ids !== undefined || body.new_author_names !== undefined) {
    let allAuthorIds: string[]
    try {
      allAuthorIds = [...new Set([
        ...(body.author_ids ?? []),
        ...await upsertNames("authors", body.new_author_names ?? []),
      ])]
    } catch (err) {
      return NextResponse.json({ error: `Yazarlar kaydedilemedi: ${String(err)}` }, { status: 500 })
    }
    // Never replace the current authors with an empty list.
    if (allAuthorIds.length === 0) {
      return NextResponse.json({ error: "En az bir yazar ekleyin" }, { status: 400 })
    }
    const { data: authorRows } = await supabase.from("authors").select("id, name").in("id", allAuthorIds)
    const nameById = Object.fromEntries((authorRows ?? []).map((a) => [a.id, a.name]))
    updates.authors = allAuthorIds.map((id) => nameById[id] ?? "").filter(Boolean).join(", ")
    updates.authors_needs_review = false
    // Write the new links before removing the old ones, so a failure never
    // leaves the article without authors.
    const { error: linkError } = await supabase.from("article_authors").upsert(
      allAuthorIds.map((authorId, position) => ({ article_id: id, author_id: authorId, position })),
      { onConflict: "article_id,author_id" }
    )
    const { error: unlinkError } = linkError ? { error: linkError } : await supabase
      .from("article_authors").delete().eq("article_id", id).not("author_id", "in", `(${allAuthorIds.join(",")})`)
    if (unlinkError) {
      return NextResponse.json({ error: `Yazarlar güncellenemedi: ${unlinkError.message}` }, { status: 500 })
    }
  }

  // Tag update: add the new links before removing the old ones, so a failure
  // never leaves the article without tags.
  if (body.tag_ids !== undefined || body.new_tags !== undefined) {
    try {
      const keep = [...new Set([
        ...(body.tag_ids ?? []),
        ...await upsertNames("tags", body.new_tags ?? [], (n) => n.toLowerCase()),
      ])]
      if (keep.length > 0) {
        const { error } = await supabase
          .from("article_tags")
          .upsert(keep.map((tag_id) => ({ article_id: id, tag_id })), { onConflict: "article_id,tag_id" })
        if (error) throw new Error(error.message)
      }
      const { data: current, error } = await supabase.from("article_tags").select("tag_id").eq("article_id", id)
      if (error) throw new Error(error.message)
      const removed = current.map((t) => t.tag_id).filter((tagId) => !keep.includes(tagId))
      if (removed.length > 0) {
        const { error } = await supabase.from("article_tags").delete().eq("article_id", id).in("tag_id", removed)
        if (error) throw new Error(error.message)
      }
    } catch (err) {
      return NextResponse.json({ error: `Etiketler güncellenemedi: ${String(err)}` }, { status: 500 })
    }
  }

  if (Object.keys(updates).length === 0) return NextResponse.json({ ok: true })

  const { data: updated, error } = await supabase.from("articles").update(updates).eq("id", id).select("*").single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (updated.source_url !== article.source_url) after(() => storeMissingReferences([updated]))
  return NextResponse.json(updated)
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  // ── 1. Load article + its current tag IDs (needed for orphan cleanup) ───────
  const [articleResult, tagLinksResult] = await Promise.all([
    visibleArticles(session.user.id).then((articles) => articles.select("*").eq("id", id).maybeSingle()),
    supabase.from("article_tags").select("tag_id").eq("article_id", id),
  ])

  const { data: article, error: articleError } = articleResult
  if (articleError || !article) {
    return NextResponse.json({ error: "Makale bulunamadı" }, { status: 404 })
  }
  const tagIds = (tagLinksResult.data ?? []).map((t) => t.tag_id)

  // ── 2. App-layer permission check (first line of defense) ──────────────────
  const requesterIsAdmin = isAdmin(session.user.email)
  if (!requesterIsAdmin && article.added_by !== session.user.id) {
    return NextResponse.json({ error: "Bu makaleyi silme yetkiniz yok" }, { status: 403 })
  }

  // ── 3. Delete PDF from Drive ───────────────────────────────────────────────
  // A file that is already gone is not an error, see lib/storage.ts.
  let driveDeleted = true
  if (article.drive_file_id) {
    try {
      await removePdf(article)
    } catch (err) {
      console.error("Drive file deletion failed:", err)
      driveDeleted = false
      if (!requesterIsAdmin) {
        return NextResponse.json(
          { error: "PDF Drive üzerinden silinemedi. Makale kaydı korunuyor." },
          { status: 500 }
        )
      }
      // Admin: log drive failure but proceed to remove the DB row.
    }
  }

  // ── 4. Delete article row (user-scoped client → RLS second-line defense) ───
  // CASCADE on article_tags and project_articles cleans up all references.
  const userDb = await createUserScopedClient(session.user.id)
  const { data: deleted, error: deleteError } = await userDb.from("articles").delete().eq("id", id).select("id")
  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 })
  }
  // RLS hides rows instead of failing: no row back means nothing was deleted.
  if (deleted.length === 0) {
    return NextResponse.json({ error: "Makale kaydı silinemedi (veritabanı yetkisi reddetti)" }, { status: 500 })
  }

  // ── 5. Delete orphaned tags (tags no longer referenced by any article) ──────
  if (tagIds.length > 0) {
    const { data: stillUsed } = await supabase
      .from("article_tags")
      .select("tag_id")
      .in("tag_id", tagIds)

    const stillUsedSet = new Set((stillUsed ?? []).map((r) => r.tag_id))
    const orphaned = tagIds.filter((tid) => !stillUsedSet.has(tid))

    if (orphaned.length > 0) {
      await supabase.from("tags").delete().in("id", orphaned)
    }
  }

  // ── 6. Log the deletion before side effects
  await supabase.from("activity_log").insert({
    action_type: "article_delete",
    actor_id: session.user.id,
    article_id: null, // the row is gone; its id would break the foreign key and lose this entry
    old_value: {
      article_id: id, title: article.title, field_id: article.field_id, source_url: article.source_url,
      ...(article.visibility === "restricted" && { restricted: true }),
    },
    new_value: {},
  })

  // ── 7. Delete orphaned sub-field (no articles, no sub-fields, has a parent) ─
  // Deleting a Drive folder removes everything below it, so a field that still
  // has sub-fields must be kept. If a count fails, treat the field as non-empty.
  let deletedSubfieldName: string | null = null
  if (article.field_id) {
    const { data: field } = await supabase
      .from("fields")
      .select("id, name, parent_id, drive_folder_id")
      .eq("id", article.field_id)
      .single()

    if (field?.parent_id) {
      const [articlesLeft, childrenLeft] = await Promise.all([
        supabase.from("articles").select("id", { count: "exact", head: true }).eq("field_id", field.id),
        supabase.from("fields").select("id", { count: "exact", head: true }).eq("parent_id", field.id),
      ])
      const isEmpty =
        !articlesLeft.error && !childrenLeft.error &&
        articlesLeft.count === 0 && childrenLeft.count === 0

      if (isEmpty) {
        // Remove the row first: if it fails (e.g. an article was added meanwhile)
        // the Drive folder stays untouched.
        const { error: fieldDeleteError } = await supabase.from("fields").delete().eq("id", field.id)
        if (!fieldDeleteError) {
          deletedSubfieldName = field.name
          revalidateFields()
          if (field.drive_folder_id) {
            try {
              await deleteFileFromDrive(field.drive_folder_id)
            } catch (err) {
              console.error("Orphan field folder deletion failed (non-fatal):", err)
            }
          }
        }
      }
    }
  }

  return NextResponse.json({
    ok: true,
    driveDeleted,
    warning: requesterIsAdmin && !driveDeleted ? "Makale kaydı silindi, ancak Drive dosyası silinemedi." : undefined,
    deletedSubfieldName,
  })
}

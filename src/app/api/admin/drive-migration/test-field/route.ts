import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { isAdmin } from "@/lib/permissions"
import { driveRoot, createDriveFolder, moveDriveFile } from "@/lib/drive"
import { visibleArticles } from "@/lib/access"
import { isInFieldFolder } from "@/lib/storage"

/**
 * GET  /api/admin/drive-migration/test-field
 *   — dry-run: shows the non-admin field and what would change, touches nothing.
 *
 * POST /api/admin/drive-migration/test-field
 *   Body: { dry_run?: boolean }  (default: dry_run = true for safety)
 *   — with dry_run=false: creates new central folder, moves article files,
 *     updates drive_folder_id in DB. Reports before/after.
 *
 * Field folder migration strategy (Yol B variant for folders):
 *   1. Create a NEW Drive folder (central credentials) with same name, same parent.
 *   2. Move each article's Drive file from old folder → new folder.
 *      (Central account owns the article files, so this succeeds.)
 *   3. Update fields.drive_folder_id to new folder ID.
 *   4. Old folder is left untouched (non-admin user still owns it).
 *
 * Only accessible by admin.
 */

async function getNonAdminField(adminUserId: string) {
  const { data: fields } = await supabase
    .from("fields")
    .select("id, name, parent_id, drive_folder_id, created_by")
    .neq("created_by", adminUserId)
    .not("created_by", "is", null)
    .not("drive_folder_id", "is", null)

  return fields ?? []
}

export async function GET() {
  const session = await auth()
  if (!session || !isAdmin(session.user.email)) {
    return NextResponse.json({ error: "Admin yetkisi gerekli" }, { status: 403 })
  }

  const { data: adminUser } = await supabase
    .from("users").select("id").eq("email", session.user.email!).single()
  if (!adminUser) return NextResponse.json({ error: "Admin kullanıcı bulunamadı" }, { status: 404 })

  const nonAdminFields = await getNonAdminField(adminUser.id)

  const fieldDetails = await Promise.all(
    nonAdminFields.map(async (f) => {
      const { data: creator } = await supabase
        .from("users").select("email, name").eq("id", f.created_by!).single()
      const { count: articleCount } = await supabase
        .from("articles").select("id", { count: "exact", head: true }).eq("field_id", f.id)
      const { data: articles } = await (await visibleArticles(adminUser.id))
        .select("id, title, drive_file_id").eq("field_id", f.id)

      let parentField: { name: string; drive_folder_id: string | null } | null = null
      if (f.parent_id) {
        const { data: pf } = await supabase
          .from("fields").select("name, drive_folder_id").eq("id", f.parent_id).single()
        parentField = pf
      }

      return {
        id: f.id,
        name: f.name,
        current_drive_folder_id: f.drive_folder_id,
        created_by_email: creator?.email,
        parent_field_name: parentField?.name ?? "(root)",
        parent_drive_folder_id: parentField?.drive_folder_id ?? await driveRoot(),
        article_count: articleCount ?? 0,
        articles: (articles ?? []).map((a) => ({ id: a.id, title: a.title, drive_file_id: a.drive_file_id })),
        migration_plan: [
          `1. Merkezi hesapla "${f.name}" adında yeni Drive klasörü oluştur (parent: ${parentField?.name ?? "root"})`,
          `2. ${articleCount ?? 0} makale dosyasını yeni klasöre taşı`,
          `3. DB'de fields.drive_folder_id → yeni klasör ID`,
          "4. Eski klasör silinmez (non-admin sahibi duruyor)",
        ],
      }
    })
  )

  return NextResponse.json({
    central_drive_configured: !!process.env.CENTRAL_DRIVE_REFRESH_TOKEN,
    fields_needing_migration: fieldDetails.length,
    fields: fieldDetails,
    next_step: 'POST /api/admin/drive-migration/test-field ile body {"dry_run":false} geçirince gerçekleştir',
  })
}

export async function POST(request: Request) {
  const session = await auth()
  if (!session || !isAdmin(session.user.email)) {
    return NextResponse.json({ error: "Admin yetkisi gerekli" }, { status: 403 })
  }

  if (!process.env.CENTRAL_DRIVE_REFRESH_TOKEN) {
    return NextResponse.json({ error: "CENTRAL_DRIVE_REFRESH_TOKEN ayarlanmamış" }, { status: 503 })
  }

  const body = await request.json().catch(() => ({})) as { dry_run?: boolean }
  const dryRun = body.dry_run !== false // default: true (safe)

  const { data: adminUser } = await supabase
    .from("users").select("id").eq("email", session.user.email!).single()
  if (!adminUser) return NextResponse.json({ error: "Admin kullanıcı bulunamadı" }, { status: 404 })

  const nonAdminFields = await getNonAdminField(adminUser.id)
  if (nonAdminFields.length === 0) {
    return NextResponse.json({ ok: true, message: "Göç gereken alan bulunamadı" })
  }

  const results = []

  for (const field of nonAdminFields) {
    // Determine parent Drive folder ID
    let parentDriveFolderId: string = await driveRoot()
    if (field.parent_id) {
      const { data: pf } = await supabase
        .from("fields").select("drive_folder_id").eq("id", field.parent_id).single()
      if (pf?.drive_folder_id) parentDriveFolderId = pf.drive_folder_id
    }

    const { data: inField } = await supabase.from("articles").select("*").eq("field_id", field.id)
    const articles = inField?.filter(isInFieldFolder) // private files are kept elsewhere

    const fieldResult: Record<string, unknown> = {
      field_id: field.id,
      field_name: field.name,
      old_drive_folder_id: field.drive_folder_id,
      dry_run: dryRun,
      articles_to_move: (articles ?? []).map((a) => ({ id: a.id, title: a.title })),
    }

    if (dryRun) {
      fieldResult.status = "dry_run — hiçbir şey değiştirilmedi"
      results.push(fieldResult)
      continue
    }

    // STEP 1: Create new centrally-owned folder
    let newFolderId: string
    try {
      newFolderId = await createDriveFolder(field.name, parentDriveFolderId)
      fieldResult.new_drive_folder_id = newFolderId
    } catch (err) {
      fieldResult.status = `HATA — yeni klasör oluşturulamadı: ${String(err)}`
      results.push(fieldResult)
      continue
    }

    // STEP 2: Move article files from old folder to new folder
    const movedArticles: string[] = []
    const failedArticles: string[] = []
    for (const article of articles ?? []) {
      if (!article.drive_file_id || !field.drive_folder_id) continue
      try {
        await moveDriveFile(article.drive_file_id, newFolderId, field.drive_folder_id)
        movedArticles.push(article.id)
      } catch (err) {
        console.error(`Article ${article.id} taşınamadı:`, err)
        failedArticles.push(`${article.id} (${article.title}): ${String(err)}`)
      }
    }

    if (failedArticles.length > 0) {
      fieldResult.status = "KISMEN BAŞARILI — bazı dosyalar taşınamadı"
      fieldResult.failed_articles = failedArticles
      fieldResult.moved_articles = movedArticles
      fieldResult.warning = `DB güncellenmedi. Yeni Drive klasörünü (${newFolderId}) manuel inceleyin.`
      results.push(fieldResult)
      continue
    }

    // STEP 3: Update drive_folder_id in DB
    const { error: dbError } = await supabase
      .from("fields")
      .update({ drive_folder_id: newFolderId })
      .eq("id", field.id)

    if (dbError) {
      fieldResult.status = `KRİTİK — Drive taşındı ama DB güncellenemedi: ${dbError.message}`
      fieldResult.action_needed = `fields.drive_folder_id = '${newFolderId}' olarak manuel güncelle (field id: ${field.id})`
      results.push(fieldResult)
      continue
    }

    fieldResult.status = "BAŞARILI"
    fieldResult.moved_articles_count = movedArticles.length
    fieldResult.note = `Eski klasör (${field.drive_folder_id}) silinmedi — orijinal sahibinin Drive'ında duruyor.`
    results.push(fieldResult)
  }

  return NextResponse.json({ ok: true, dry_run: dryRun, results })
}

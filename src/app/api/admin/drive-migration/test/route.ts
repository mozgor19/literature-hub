import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { visibleArticles } from "@/lib/access"
import { isInFieldFolder } from "@/lib/storage"
import { isAdmin } from "@/lib/permissions"
import { copyDriveFile } from "@/lib/drive"

/**
 * POST /api/admin/drive-migration/test
 * Body: { article_id: string }
 *
 * Yol B dry run for ONE article:
 * 1. Copies the Drive file to the same parent folder using central credentials.
 * 2. Updates drive_file_id + drive_web_link in DB to the new copy.
 * 3. The original file is left untouched (safe rollback possible).
 * Returns before/after info for review.
 *
 * Run this on a low-value article first. If satisfied, run the bulk migration.
 * Only accessible by admin.
 */
export async function POST(request: Request) {
  const session = await auth()
  if (!session || !isAdmin(session.user.email)) {
    return NextResponse.json({ error: "Admin yetkisi gerekli" }, { status: 403 })
  }

  if (!process.env.CENTRAL_DRIVE_REFRESH_TOKEN) {
    return NextResponse.json({
      error: "CENTRAL_DRIVE_REFRESH_TOKEN ayarlanmamış. Önce OAuth Playground ile token alın ve .env.local'e ekleyin.",
    }, { status: 503 })
  }

  const body = await request.json() as { article_id?: string }
  if (!body.article_id) {
    return NextResponse.json({ error: "article_id gerekli" }, { status: 400 })
  }

  const { data: article } = await (await visibleArticles(session.user.id))
    .select("*, fields!field_id(drive_folder_id)")
    .eq("id", body.article_id)
    .maybeSingle()

  if (!article) return NextResponse.json({ error: "Makale bulunamadı" }, { status: 404 })
  if (!isInFieldFolder(article)) return NextResponse.json({ error: "Gizli makalenin dosyası ortak klasöre kopyalanamaz" }, { status: 422 })

  const fieldDriveFolderId = (article.fields as { drive_folder_id: string | null } | null)?.drive_folder_id
  if (!fieldDriveFolderId) {
    return NextResponse.json({ error: "Bu makalenin alanında Drive klasörü yok" }, { status: 422 })
  }

  const before = {
    drive_file_id: article.drive_file_id,
    drive_web_link: article.drive_web_link,
  }

  let newFile: { fileId: string; webViewLink: string }
  try {
    // Copy using central credentials (no fallback user token — must use central)
    newFile = await copyDriveFile(article.drive_file_id, fieldDriveFolderId)
  } catch (err) {
    return NextResponse.json({ error: `Drive kopyalama hatası: ${String(err)}` }, { status: 500 })
  }

  // Update DB
  const { error: dbError } = await supabase
    .from("articles")
    .update({ drive_file_id: newFile.fileId, drive_web_link: newFile.webViewLink })
    .eq("id", body.article_id)

  if (dbError) {
    return NextResponse.json({
      error: `KRİTİK: Drive kopyalandı (yeni ID: ${newFile.fileId}) ama DB güncellenemedi: ${dbError.message}. Yeni Drive kopyasını silip eski ID'ye geri döndürün.`,
    }, { status: 500 })
  }

  return NextResponse.json({
    ok: true,
    article_id: body.article_id,
    title: article.title,
    before,
    after: { drive_file_id: newFile.fileId, drive_web_link: newFile.webViewLink },
    note: "Eski Drive dosyası silinmedi — orijinal sahibinin Drive'ında duruyor. Test başarılıysa toplu göçü onaylayın.",
  })
}

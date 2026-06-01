import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { isAdmin } from "@/lib/permissions"

/**
 * GET /api/admin/drive-migration/report
 *
 * Reports how many articles/fields have Drive resources NOT owned by the
 * central (admin) account. Files added by the admin user are already
 * centrally owned; others need Yol B (copy+relink) migration.
 *
 * Only accessible by admin.
 */
export async function GET() {
  const session = await auth()
  if (!session || !isAdmin(session.user.email)) {
    return NextResponse.json({ error: "Admin yetkisi gerekli" }, { status: 403 })
  }

  // Find the admin user's ID in the DB
  const adminEmail = session.user.email!
  const { data: adminUser } = await supabase
    .from("users")
    .select("id")
    .eq("email", adminEmail)
    .single()

  const adminUserId = adminUser?.id ?? null

  // Articles NOT added by admin
  const { count: totalArticles } = await supabase
    .from("articles")
    .select("id", { count: "exact", head: true })

  const { count: adminArticles } = await supabase
    .from("articles")
    .select("id", { count: "exact", head: true })
    .eq("added_by", adminUserId ?? "00000000-0000-0000-0000-000000000000")

  const needsMigrationCount = (totalArticles ?? 0) - (adminArticles ?? 0)

  // Get a sample of articles needing migration (first 10)
  const { data: sampleArticles } = await supabase
    .from("articles")
    .select("id, title, drive_file_id, drive_web_link, added_by, field_id, fields!field_id(drive_folder_id)")
    .neq("added_by", adminUserId ?? "00000000-0000-0000-0000-000000000000")
    .not("added_by", "is", null)
    .limit(10)

  // Fields NOT created by admin
  const { count: totalFields } = await supabase
    .from("fields")
    .select("id", { count: "exact", head: true })

  const { count: adminFields } = await supabase
    .from("fields")
    .select("id", { count: "exact", head: true })
    .eq("created_by", adminUserId ?? "00000000-0000-0000-0000-000000000000")

  return NextResponse.json({
    admin_user_id: adminUserId,
    admin_email: adminEmail,
    central_drive_configured: !!process.env.CENTRAL_DRIVE_REFRESH_TOKEN,
    articles: {
      total: totalArticles ?? 0,
      owned_by_admin: adminArticles ?? 0,
      needs_migration: needsMigrationCount,
    },
    fields: {
      total: totalFields ?? 0,
      created_by_admin: adminFields ?? 0,
      not_by_admin: (totalFields ?? 0) - (adminFields ?? 0),
    },
    sample_articles_needing_migration: (sampleArticles ?? []).map((a) => ({
      id: a.id,
      title: a.title,
      drive_file_id: a.drive_file_id,
      field_drive_folder_id: (a.fields as { drive_folder_id: string | null } | null)?.drive_folder_id,
    })),
  })
}

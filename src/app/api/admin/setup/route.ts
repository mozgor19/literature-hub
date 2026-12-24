import { NextResponse } from "next/server"
import { requireSharing, sharingReady } from "@/lib/access"
import { ApiError, route } from "@/lib/api"
import { centralAccountInEnv, storeCentral, storedCentral } from "@/lib/central-account"
import { buildUserClient, createDriveFolder, driveFileInfo, driveRoot } from "@/lib/drive"
import { googleSignIn } from "@/lib/google-token"
import { notebookEnabled } from "@/lib/notebooklm"
import { supabase } from "@/lib/supabase"

const LIBRARY_FOLDER = "Literature Hub - Ortak kütüphane"

export interface SetupCheck {
  id: string
  title: string
  state: "ok" | "missing" | "optional"
  detail: string
}

export interface SetupState {
  checks: SetupCheck[]
  drive: { connected: boolean; can_connect: boolean; folder_id: string | null }
}

const isSet = (name: string) => !!process.env[name]?.trim()

/** Is the shared folder there, and can the app reach it? */
async function sharedDrive(): Promise<{ folderId: string | null; problem: string | null }> {
  try {
    const folderId = await driveRoot()
    const info = await driveFileInfo(folderId)
    if (!info) return { folderId, problem: "Ortak klasör bulunamadı ya da uygulamanın hesabı ona erişemiyor." }
    return { folderId, problem: info.trashed ? "Ortak klasör çöp kutusunda. Google Drive'da geri yükleyin." : null }
  } catch (err) {
    if (err instanceof ApiError) return { folderId: null, problem: "Ortak kütüphanenin duracağı Google Drive henüz bağlanmamış." }
    console.error("Checking the shared Drive failed:", err instanceof Error ? err.message : err)
    return { folderId: null, problem: "Google Drive izni geçersiz. Ortak Drive'ın hesabıyla çıkış yapıp yeniden giriş yapın." }
  }
}

/** Only says whether a setting is there, never its value. */
async function checks(problem: string | null): Promise<SetupCheck[]> {
  const [history, sharing] = await Promise.all([
    supabase.from("ai_queries").select("id").limit(1).then(({ error }) => !error),
    sharingReady(),
  ])
  const missing = [...(history ? [] : ["018_ai_history_references.sql"]), ...(sharing ? [] : ["019_sharing_spaces.sql"])]
  const optional = (name: string, title: string, on: string, off: string): SetupCheck =>
    ({ id: name, title, state: isSet(name) ? "ok" : "optional", detail: isSet(name) ? on : `${off} (${name})` })
  return [
    {
      id: "database", title: "Veritabanı", state: missing.length ? "missing" : "ok",
      detail: missing.length ? `Supabase SQL Editor'da çalıştırılmamış: ${missing.join(", ")}` : "Bütün tablolar yerinde.",
    },
    { id: "drive", title: "Ortak Google Drive", state: problem ? "missing" : "ok", detail: problem ?? "Klasöre erişiliyor." },
    optional("ALLOWED_EMAILS", "Kimler girebilir", "Yalnızca listedeki kişiler ve yöneticiler.",
      "Şu an her Google hesabı giriş yapabilir. Sınırlamak için e-postaları ekleyin."),
    optional("OPENALEX_API_KEY", "Referans ve atıf servisi", "Kendi anahtarınız kullanılıyor.",
      "Ücretsiz anahtar eklenirse referanslar yoğun saatlerde de gelir."),
    {
      id: "notebook", title: "NotebookLM'e doğrudan aktarma", state: notebookEnabled() ? "ok" : "optional",
      detail: notebookEnabled() ? "Açık." : "Kapalı; ZIP indirip elle yükleme her zaman çalışır. (NOTEBOOKLM_API)",
    },
    ...(isSet("VERCEL") ? [{
      id: "upload", title: "En büyük PDF", state: "optional" as const,
      detail: "Vercel'de tek seferde en çok 4,5 MB yüklenebilir. Kendi sunucunuzda bu sınır yoktur.",
    }] : []),
  ]
}

export const GET = route(async ({ admin }) => {
  if (!admin) throw new ApiError(403, "Yönetici yetkisi gerekli")
  const { folderId, problem } = await sharedDrive()
  return NextResponse.json({
    checks: await checks(problem),
    drive: { connected: !problem, can_connect: !centralAccountInEnv() && !!problem, folder_id: folderId },
  } satisfies SetupState)
})

// POST — the Drive of the signed-in admin becomes the home of the shared library.
export const POST = route(async ({ request, admin, userId }) => {
  if (!admin) throw new ApiError(403, "Yönetici yetkisi gerekli")
  if (centralAccountInEnv()) throw new ApiError(409, "Ortak Drive ortam değişkenleriyle ayarlanmış, buradan değiştirilemez")
  await requireSharing()
  const existing = await storedCentral()
  if (existing && existing.user_id !== userId) {
    throw new ApiError(409, "Ortak Drive başka bir yöneticinin hesabına bağlı. Dosyalar orada olduğu için o hesapla yenilenmeli")
  }
  const { refreshToken } = await googleSignIn(request)
  const client = buildUserClient(refreshToken)
  let folderId = existing?.folder_id ?? process.env.DRIVE_ROOT_FOLDER_ID
  try {
    if (!folderId || (await driveFileInfo(folderId, client))?.trashed !== false) {
      folderId = await createDriveFolder(LIBRARY_FOLDER, "root", client)
    }
  } catch (err) {
    console.error("Connecting the shared Drive failed:", err instanceof Error ? err.message : err)
    throw new ApiError(409, "Google Drive izni alınamadı. Çıkış yapıp yeniden giriş yapın ve izin ekranında Drive kutusunu işaretli bırakın.")
  }
  await storeCentral(userId, refreshToken, folderId)
  return NextResponse.json({ folder_id: folderId }, { status: 201 })
})

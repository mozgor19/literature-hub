import { NextResponse } from "next/server"
import { requireSharing } from "@/lib/access"
import { ApiError, must, route } from "@/lib/api"
import { googleSignIn } from "@/lib/google-token"
import { connectDrive, privatePlace, relocatePdf } from "@/lib/storage"
import { supabase } from "@/lib/supabase"

export const maxDuration = 300

const FILES_PER_REQUEST = 5

async function filesIn(userId: string): Promise<number> {
  const { count, error } = await supabase.from("articles").select("id", { count: "exact", head: true }).eq("drive_user_id", userId)
  if (error) throw new Error(error.message || "Counting files failed")
  return count ?? 0
}

export const GET = route(async ({ userId }) => {
  await requireSharing()
  const { data, error } = await supabase.from("drive_connections").select("folder_id, connected_at").eq("user_id", userId).maybeSingle()
  if (error) must({ data: null, error })
  return NextResponse.json({ connected: !!data, folder_id: data?.folder_id ?? null, files: data ? await filesIn(userId) : 0 })
})

// POST — keep the user's private articles in their own Drive from now on.
export const POST = route(async ({ request, userId }) => {
  await requireSharing()
  await connectDrive(userId, (await googleSignIn(request)).refreshToken)
  return NextResponse.json({ ok: true }, { status: 201 })
})

// DELETE — moves the files back to the app's closed folder, a few per request, and
// disconnects after the last one. The browser repeats the call while `remaining` > 0.
export const DELETE = route(async ({ userId }) => {
  await requireSharing()
  // From here on no new file goes there.
  must(await supabase.from("spaces").update({ drive_user_id: null }).eq("drive_user_id", userId).select("id"))
  const articles = must(await supabase.from("articles").select("*").eq("drive_user_id", userId).order("id").limit(FILES_PER_REQUEST))
  for (const article of articles) {
    const { at, done, undo } = await relocatePdf(article.id, article, await privatePlace(null, [])).catch((err) => {
      console.error("Moving a file back failed:", err instanceof Error ? err.message : err)
      throw new ApiError(409, "Dosyalar geri taşınamadı. Çıkış yapıp yeniden giriş yapın ve tekrar deneyin; dosyalarınız Drive'ınızda duruyor")
    })
    const { error } = await supabase.from("articles").update(at).eq("id", article.id)
    if (error) {
      await undo()
      must({ data: null, error })
    }
    await done()
  }
  const remaining = await filesIn(userId)
  if (remaining === 0) must(await supabase.from("drive_connections").delete().eq("user_id", userId).select("user_id"))
  return NextResponse.json({ remaining })
})

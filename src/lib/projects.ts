import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, must } from "@/lib/api"

/** Same rule as project articles: only the project owner or an admin may change contents. */
export async function requireProjectEditor(projectId: string, userId: string, admin: boolean): Promise<void> {
  const project = must(await supabase.from("projects").select("created_by").eq("id", projectId).single())
  if (!admin && project.created_by !== userId) {
    throw new ApiError(403, "Bu projeyi yalnızca proje sahibi veya admin değiştirebilir")
  }
}

/** JSON answer for a failed project write; a missing `goals` column means migration 017 is not applied. */
export function projectError(error: { code?: string; message: string }): NextResponse {
  return error.code === "PGRST204"
    ? NextResponse.json({ error: "Proje hedefleri için veritabanı migration'ı henüz uygulanmamış" }, { status: 503 })
    : NextResponse.json({ error: error.message }, { status: 500 })
}

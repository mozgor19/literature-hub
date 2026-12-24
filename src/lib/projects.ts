import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { visibleProjects } from "@/lib/access"
import { ApiError, must } from "@/lib/api"
import { requireSpaceMember } from "@/lib/spaces"
import type { DBProject } from "@/types/database"

/** Who may change the contents of a project: its owner, an admin, and the members of its group. */
export async function canEditProject(
  project: Pick<DBProject, "created_by" | "space_id">, userId: string, admin: boolean
): Promise<boolean> {
  if (admin || project.created_by === userId) return true
  if (!project.space_id) return false
  const { data } = await supabase.from("space_members").select("role")
    .eq("space_id", project.space_id).eq("user_id", userId).maybeSingle()
  return !!data
}

export async function requireProjectEditor(projectId: string, userId: string, admin: boolean): Promise<DBProject> {
  const { data: project, error } = await (await visibleProjects(userId)).select("*").eq("id", projectId).maybeSingle()
  if (error) must({ data: null, error })
  if (!project) throw new ApiError(404, "Proje bulunamadı")
  if (!await canEditProject(project, userId, admin)) {
    throw new ApiError(403, "Bu projeyi yalnızca proje sahibi, grubunun üyeleri veya admin değiştirebilir")
  }
  return project
}

/** The group and visibility sent for a project; empty without a group, so it also works before migration 019. */
export async function parseProjectSpace(
  input: { space_id?: unknown; visibility?: unknown }, userId: string
): Promise<Pick<DBProject, "space_id" | "visibility">> {
  if (!input.space_id) return {}
  if (typeof input.space_id !== "string") throw new ApiError(400, "Geçersiz grup")
  await requireSpaceMember(input.space_id, userId)
  return { space_id: input.space_id, visibility: input.visibility === "public" ? "public" : "space" }
}

/** JSON answer for a failed project write; a missing `goals` column means migration 017 is not applied. */
export function projectError(error: { code?: string; message: string }): NextResponse {
  return error.code === "PGRST204"
    ? NextResponse.json({ error: "Proje hedefleri için veritabanı migration'ı henüz uygulanmamış" }, { status: 503 })
    : NextResponse.json({ error: error.message }, { status: 500 })
}

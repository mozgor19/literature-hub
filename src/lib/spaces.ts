import { randomBytes } from "node:crypto"
import { ApiError, must } from "@/lib/api"
import { requireSharing, visibleSpaces } from "@/lib/access"
import { supabase } from "@/lib/supabase"
import type { SpaceRole, SpaceRow } from "@/types/database"

const INVITE_DAYS = 14

/** The group and the role of `userId` in it: null for a visitor of a public group. */
export async function requireSpace(spaceId: string, userId: string): Promise<{ space: SpaceRow; role: SpaceRole | null }> {
  await requireSharing()
  const [space, member] = await Promise.all([
    visibleSpaces(userId).then((spaces) => spaces.select("*").eq("id", spaceId).maybeSingle()),
    supabase.from("space_members").select("role").eq("space_id", spaceId).eq("user_id", userId).maybeSingle(),
  ])
  if (space.error) must({ data: null, error: space.error })
  if (member.error) must({ data: null, error: member.error })
  if (!space.data) throw new ApiError(404, "Grup bulunamadı")
  return { space: space.data, role: member.data?.role ?? null }
}

export async function requireSpaceMember(spaceId: string, userId: string): Promise<{ space: SpaceRow; role: SpaceRole }> {
  const { space, role } = await requireSpace(spaceId, userId)
  if (!role) throw new ApiError(403, "Bunu yalnızca grup üyeleri yapabilir")
  return { space, role }
}

export async function requireSpaceManager(spaceId: string, userId: string): Promise<SpaceRow> {
  const { space, role } = await requireSpace(spaceId, userId)
  if (role !== "manager") throw new ApiError(403, "Bunu yalnızca grup yöneticileri yapabilir")
  return space
}

/** Ids of the groups the user belongs to. */
export async function memberSpaceIds(userId: string): Promise<Set<string>> {
  const rows = must(await supabase.from("space_members").select("space_id").eq("user_id", userId))
  return new Set(rows.map((row) => row.space_id))
}

/** Tell people that they were added to a group. Best effort. */
export async function notifySpaceMembers(spaceId: string, actorId: string, userIds: string[]): Promise<void> {
  if (userIds.length === 0) return
  const { error } = await supabase.from("notifications").insert(userIds.map((user_id) => ({
    user_id, type: "space_added", actor_id: actorId, space_id: spaceId,
  })))
  if (error) console.error("Group notifications failed:", error.message)
}

export function newInvite(): { invite_token: string; invite_expires_at: string } {
  return {
    invite_token: randomBytes(24).toString("base64url"),
    invite_expires_at: new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000).toISOString(),
  }
}

/** The group an invitation link leads to; the same answer for a wrong and an expired link. */
export async function spaceOfInvite(token: string): Promise<SpaceRow> {
  await requireSharing()
  const { data, error } = await supabase.from("spaces").select("*").eq("invite_token", token).maybeSingle()
  if (error) must({ data: null, error })
  if (!data?.invite_expires_at || Date.parse(data.invite_expires_at) < Date.now()) {
    throw new ApiError(404, "Bu davet bağlantısı geçersiz veya süresi dolmuş. Grup yöneticisinden yenisini isteyin")
  }
  return data
}

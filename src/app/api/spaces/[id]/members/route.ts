import { NextResponse } from "next/server"
import { ApiError, idList, jsonBody, must, route } from "@/lib/api"
import { notifySpaceMembers, requireSpaceManager, requireSpaceMember } from "@/lib/spaces"
import { supabase } from "@/lib/supabase"

type Params = { id: string }

/** A group must keep someone who can manage it. */
async function requireOtherManager(spaceId: string, userId: string): Promise<void> {
  const others = must(await supabase.from("space_members").select("user_id")
    .eq("space_id", spaceId).eq("role", "manager").neq("user_id", userId).limit(1))
  if (others.length === 0) throw new ApiError(409, "Grubun en az bir yöneticisi olmalı. Önce başka bir üyeyi yönetici yapın")
}

// POST { user_ids } — add members (managers only).
export const POST = route<Params>(async ({ request, params: { id }, userId }) => {
  await requireSpaceManager(id, userId)
  const userIds = idList((await jsonBody(request)).user_ids)
  if (userIds.length === 0) throw new ApiError(400, "En az bir kişi seçin")
  const added = must(await supabase.from("space_members")
    .upsert(userIds.map((user_id) => ({ space_id: id, user_id })), { onConflict: "space_id,user_id", ignoreDuplicates: true })
    .select("user_id"))
  await notifySpaceMembers(id, userId, added.map((m) => m.user_id))
  return NextResponse.json({ added: added.length }, { status: 201 })
})

// PATCH { user_id, role } — managers only.
export const PATCH = route<Params>(async ({ request, params: { id }, userId }) => {
  await requireSpaceManager(id, userId)
  const { user_id, role } = await jsonBody(request)
  if (typeof user_id !== "string" || (role !== "manager" && role !== "member")) throw new ApiError(400, "Geçersiz istek")
  if (role === "member") await requireOtherManager(id, user_id)
  must(await supabase.from("space_members").update({ role })
    .eq("space_id", id).eq("user_id", user_id).select("user_id").single())
  return NextResponse.json({ ok: true })
})

// DELETE ?user_id= — a manager removes anyone, a member leaves.
export const DELETE = route<Params>(async ({ request, params: { id }, userId }) => {
  const target = new URL(request.url).searchParams.get("user_id") ?? userId
  const { role } = await requireSpaceMember(id, userId)
  if (target !== userId && role !== "manager") throw new ApiError(403, "Üyeleri yalnızca grup yöneticileri çıkarabilir")
  const member = must(await supabase.from("space_members").select("role").eq("space_id", id).eq("user_id", target).single())
  if (member.role === "manager") await requireOtherManager(id, target)
  must(await supabase.from("space_members").delete().eq("space_id", id).eq("user_id", target).select("user_id"))
  // Their Drive is theirs: new files of the group no longer go there.
  must(await supabase.from("spaces").update({ drive_user_id: null }).eq("id", id).eq("drive_user_id", target).select("id"))
  return NextResponse.json({ ok: true })
})

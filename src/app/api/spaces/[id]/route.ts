import { NextResponse } from "next/server"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"
import { requireSpace, requireSpaceManager } from "@/lib/spaces"
import { supabase } from "@/lib/supabase"

type Params = { id: string }

// GET — the group with its members. The invitation is only for managers.
export const GET = route<Params>(async ({ params: { id }, userId }) => {
  const { space, role } = await requireSpace(id, userId)
  const members = must(await supabase
    .from("space_members").select("role, user:users!user_id(id, name, email, image)")
    .eq("space_id", id).order("added_at")) as unknown as Array<{
      role: string; user: { id: string; name: string | null; email: string; image: string | null }
    }>
  const { invite_token, invite_expires_at, ...rest } = space
  const inviteOpen = role === "manager" && !!invite_expires_at && Date.parse(invite_expires_at) > Date.now()
  return NextResponse.json({
    ...rest, role,
    members: members.map(({ role, user }) => ({ id: user.id, name: user.name ?? user.email, image: user.image, role })),
    invite: inviteOpen ? { token: invite_token, expires_at: invite_expires_at } : null,
  })
})

// PATCH { name?, description?, visibility?, use_my_drive? } — managers only.
export const PATCH = route<Params>(async ({ request, params: { id }, userId }) => {
  await requireSpaceManager(id, userId)
  const body = await jsonBody(request)
  const name = text(body.name, 200)
  if ("name" in body && !name) throw new ApiError(400, "Grup adı zorunludur")
  if ("visibility" in body && body.visibility !== "public" && body.visibility !== "members") {
    throw new ApiError(400, "Geçersiz görünürlük")
  }
  if (body.use_my_drive === true) {
    const { data } = await supabase.from("drive_connections").select("user_id").eq("user_id", userId).maybeSingle()
    if (!data) throw new ApiError(409, "Önce Profil sayfasından Google Drive'ınızı bağlayın")
  }
  must(await supabase.from("spaces").update({
    ...(name && { name }),
    ...("description" in body && { description: text(body.description, 5000) }),
    ...("visibility" in body && { visibility: body.visibility as "public" | "members" }),
    ...("use_my_drive" in body && { drive_user_id: body.use_my_drive === true ? userId : null }),
  }).eq("id", id).select("id").single())
  return NextResponse.json({ ok: true })
})

// DELETE — the articles and projects stay; only the group and its notes go.
export const DELETE = route<Params>(async ({ params: { id }, userId }) => {
  await requireSpaceManager(id, userId)
  must(await supabase.from("spaces").delete().eq("id", id).select("id"))
  return NextResponse.json({ ok: true })
})

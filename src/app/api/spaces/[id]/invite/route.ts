import { NextResponse } from "next/server"
import { must, route } from "@/lib/api"
import { newInvite, requireSpaceManager } from "@/lib/spaces"
import { supabase } from "@/lib/supabase"

type Params = { id: string }

// POST — a new invitation link; the previous one stops working.
export const POST = route<Params>(async ({ params: { id }, userId }) => {
  await requireSpaceManager(id, userId)
  const invite = newInvite()
  must(await supabase.from("spaces").update(invite).eq("id", id).select("id").single())
  return NextResponse.json({ token: invite.invite_token, expires_at: invite.invite_expires_at }, { status: 201 })
})

// DELETE — closes the invitation.
export const DELETE = route<Params>(async ({ params: { id }, userId }) => {
  await requireSpaceManager(id, userId)
  must(await supabase.from("spaces").update({ invite_token: null, invite_expires_at: null }).eq("id", id).select("id").single())
  return NextResponse.json({ ok: true })
})

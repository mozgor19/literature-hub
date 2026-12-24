import { NextResponse } from "next/server"
import { ApiError, jsonBody, must, route } from "@/lib/api"
import { spaceOfInvite } from "@/lib/spaces"
import { supabase } from "@/lib/supabase"

// POST { token } — join the group of an invitation link.
export const POST = route(async ({ request, userId }) => {
  const { token } = await jsonBody(request)
  if (typeof token !== "string" || !token) throw new ApiError(400, "Davet bağlantısı eksik")
  const space = await spaceOfInvite(token)
  must(await supabase.from("space_members")
    .upsert({ space_id: space.id, user_id: userId }, { onConflict: "space_id,user_id", ignoreDuplicates: true })
    .select("user_id"))
  return NextResponse.json({ id: space.id })
})

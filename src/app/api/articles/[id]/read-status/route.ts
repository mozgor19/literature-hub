import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { requireArticle } from "@/lib/access"
import { ApiError, jsonBody, must, route } from "@/lib/api"

type Params = { id: string }

export const GET = route<Params>(async ({ params: { id }, userId }) => {
  const { data } = await supabase
    .from("article_read_status").select("status")
    .eq("user_id", userId).eq("article_id", id).maybeSingle()
  return NextResponse.json({ status: data?.status ?? "unread" })
})

// PUT { status } — a missing row means "unread".
export const PUT = route<Params>(async ({ request, params: { id }, userId }) => {
  const { status } = await jsonBody(request)
  if (status !== "unread" && status !== "reading" && status !== "read") {
    throw new ApiError(400, "status must be unread, reading, or read")
  }
  await requireArticle(userId, id)
  if (status === "unread") {
    must(await supabase.from("article_read_status").delete()
      .eq("user_id", userId).eq("article_id", id).select("article_id"))
  } else {
    must(await supabase.from("article_read_status")
      .upsert(
        { user_id: userId, article_id: id, status, updated_at: new Date().toISOString() },
        { onConflict: "user_id,article_id" }
      )
      .select("article_id"))
  }
  return NextResponse.json({ status })
})

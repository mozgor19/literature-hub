import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { must, route } from "@/lib/api"

type Params = { chatId: string }

// GET — the questions and answers of one of the user's own chats, oldest first.
export const GET = route<Params>(async ({ params: { chatId }, userId }) =>
  NextResponse.json(must(await supabase.from("ai_queries")
    .select("id, question, answer, status, provider, access, created_at")
    .eq("chat_id", chatId).eq("user_id", userId).order("created_at"))))

// DELETE — remove one of the user's own chats.
export const DELETE = route<Params>(async ({ params: { chatId }, userId }) => {
  must(await supabase.from("ai_queries").delete().eq("chat_id", chatId).eq("user_id", userId).select("id"))
  return NextResponse.json({ ok: true })
})

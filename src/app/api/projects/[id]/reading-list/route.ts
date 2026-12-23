import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { ApiError, jsonBody, must, route } from "@/lib/api"
import { requireProjectEditor } from "@/lib/projects"

type Params = { id: string }

// PUT { article_id, state: "none" | "todo" | "done" }
export const PUT = route<Params>(async ({ request, params: { id }, userId, admin }) => {
  const { article_id, state } = await jsonBody(request)
  if (typeof article_id !== "string" || !["none", "todo", "done"].includes(state as string)) {
    throw new ApiError(400, "Geçersiz istek")
  }
  await requireProjectEditor(id, userId, admin)
  if (state === "none") {
    must(await supabase.from("project_reading_items").delete()
      .eq("project_id", id).eq("article_id", article_id).select("article_id"))
  } else {
    must(await supabase.from("project_reading_items")
      .upsert(
        { project_id: id, article_id, is_done: state === "done", added_by: userId },
        { onConflict: "project_id,article_id" }
      )
      .select("article_id"))
  }
  return NextResponse.json({ ok: true })
})

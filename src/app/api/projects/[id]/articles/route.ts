import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { requireArticle } from "@/lib/access"
import { ApiError, jsonBody, must, route } from "@/lib/api"
import { requireProjectEditor } from "@/lib/projects"

type Params = { id: string }

export const POST = route<Params>(async ({ request, params: { id }, userId, admin }) => {
  const { article_id } = await jsonBody(request)
  if (typeof article_id !== "string") throw new ApiError(400, "article_id zorunludur")
  await requireProjectEditor(id, userId, admin)
  await requireArticle(userId, article_id)
  must(await supabase
    .from("project_articles")
    .upsert({ project_id: id, article_id, added_by: userId }, { onConflict: "project_id,article_id" })
    .select("article_id"))
  return NextResponse.json({ ok: true }, { status: 201 })
})

export const DELETE = route<Params>(async ({ request, params: { id }, userId, admin }) => {
  const articleId = new URL(request.url).searchParams.get("article_id")
  if (!articleId) throw new ApiError(400, "article_id zorunludur")
  await requireProjectEditor(id, userId, admin)
  must(await supabase.from("project_articles").delete()
    .eq("project_id", id).eq("article_id", articleId).select("article_id"))
  return NextResponse.json({ ok: true })
})

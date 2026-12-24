import { NextResponse } from "next/server"
import { visibleArticles } from "@/lib/access"
import { ApiError, jsonBody, must, route } from "@/lib/api"
import { readPdf } from "@/lib/collection"
import { addPdfSource, notebookToken, parseNotebook } from "@/lib/notebooklm"

export const maxDuration = 180

// POST { notebook, article_id } — add the PDF of one article to a notebook.
export const POST = route(async ({ request, userId }) => {
  const { notebook, article_id } = await jsonBody(request)
  const target = parseNotebook(notebook)
  if (typeof article_id !== "string") throw new ApiError(400, "article_id zorunludur")
  const token = await notebookToken(request)
  const article = must(await (await visibleArticles(userId)).select("*").eq("id", article_id).single())
  const pdf = await readPdf(article).catch((err) => {
    console.error(`Reading a PDF for NotebookLM failed (Drive ID: ${article.drive_file_id}):`, err instanceof Error ? err.message : err)
    throw new ApiError(502, "PDF dosyası Drive'dan alınamadı")
  })
  await addPdfSource(token, target, article.title, pdf)
  return NextResponse.json({ ok: true }, { status: 201 })
})

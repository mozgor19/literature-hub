import { NextResponse } from "next/server"
import { ApiError, jsonBody, route } from "@/lib/api"
import { loadCollection } from "@/lib/collection"
import { addTextSource, createNotebook, MAX_SOURCES, notebookAllowed, notebookEnabled, notebookToken } from "@/lib/notebooklm"

export const maxDuration = 60

const MAX_NOTES = 900_000 // the API takes 1 MB of text

// GET — whether the direct connection is available, and allowed by the user.
export const GET = route(async ({ request }) => {
  const enabled = notebookEnabled()
  return NextResponse.json({ enabled, allowed: enabled && await notebookAllowed(request).catch(() => false) })
})

// POST { kind: "projects" | "spaces", id } — a new notebook in the user's own account with
// the notes. The browser then adds the listed articles one by one, see ./sources.
export const POST = route(async ({ request, userId }) => {
  const { kind, id } = await jsonBody(request)
  if ((kind !== "projects" && kind !== "spaces") || typeof id !== "string") throw new ApiError(400, "Geçersiz istek")
  const token = await notebookToken(request)
  const { name, articles, notes } = await loadCollection(kind, id, userId)
  if (articles.length === 0 && !notes) throw new ApiError(400, "Aktarılacak makale veya not yok")

  const notebook = await createNotebook(token, name)
  if (notes) await addTextSource(token, notebook, "Notlar", notes.slice(0, MAX_NOTES))
  const room = MAX_SOURCES - (notes ? 1 : 0)
  return NextResponse.json({
    notebook, articles: articles.slice(0, room).map(({ id, title }) => ({ id, title })), left_out: Math.max(0, articles.length - room),
  }, { status: 201 })
})

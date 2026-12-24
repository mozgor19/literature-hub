import { route } from "@/lib/api"
import { loadCollection, zipResponse } from "@/lib/collection"

export const maxDuration = 300

// GET — a ZIP with the PDFs, the bibliography and the notes.
export const GET = route<{ id: string }>(async ({ params: { id }, userId }) =>
  zipResponse(await loadCollection("projects", id, userId)))

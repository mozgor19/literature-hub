import { NextResponse } from "next/server"
import { visibleNames } from "@/lib/access"
import { isUuid, route } from "@/lib/api"
import { escapeLike } from "@/lib/postgrest"

// GET ?q=<search> — up to 20 organizations with their article count.
// GET ?ids=<id,id> — resolves already selected entries.
export const GET = route(async ({ request, userId }) => {
  const params = new URL(request.url).searchParams
  const q = params.get("q")?.trim()
  const ids = (params.get("ids") ?? "").split(",").filter(isUuid).slice(0, 100)
  return NextResponse.json(await visibleNames("organizations", userId, {
    ids, search: ids.length === 0 && q ? `%${escapeLike(q)}%` : undefined, limit: ids.length || 20,
  }))
})

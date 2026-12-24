import { NextResponse } from "next/server"
import { visibleArticles } from "@/lib/access"
import { must, route } from "@/lib/api"
import type { FieldArticle } from "@/types/database"

const BATCH = 1000 // Supabase returns at most 1000 rows per request

// GET — every article the user can see, with its field, titles only: the fields page loads this
// once, so opening a field needs no further request.
export const GET = route(async ({ userId }) => {
  const visible = await visibleArticles(userId)
  const articles: FieldArticle[] = []
  for (;;) {
    const rows = must(await visible
      .select("id, title, year, field_id")
      .order("title").order("id")
      .range(articles.length, articles.length + BATCH - 1))
    articles.push(...rows)
    if (rows.length < BATCH) return NextResponse.json(articles)
  }
})

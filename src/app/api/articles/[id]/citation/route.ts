import { NextResponse } from "next/server"
import { visibleArticles } from "@/lib/access"
import { ApiError, must, route } from "@/lib/api"
import { isCitationStale, refreshCitation } from "@/lib/citations"

// The same count is returned until it is 30 days old; see lib/citations.ts.
export const POST = route<{ id: string }>(async ({ params: { id }, userId }) => {
  const article = must(await (await visibleArticles(userId))
    .select("id, title, year, source_url, citation_count, citation_count_source, citation_count_updated_at")
    .eq("id", id)
    .single())

  const stored = {
    citation_count: article.citation_count,
    citation_count_source: article.citation_count_source,
    citation_count_updated_at: article.citation_count_updated_at,
  }
  if (stored.citation_count !== null && !isCitationStale(article)) return NextResponse.json(stored)

  let result
  try {
    result = await refreshCitation(article)
  } catch (err) {
    console.error("Citation lookup failed:", err)
    // A known count stays valid; the next visit to the list tries again.
    if (stored.citation_count !== null) return NextResponse.json(stored)
    throw new ApiError(502, "Atıf sayısı henüz alınamadı, kısa süre sonra kendiliğinden yeniden denenecek")
  }
  if (result.citation_count === null) {
    throw new ApiError(404, "Bu makale atıf veritabanında bulunamadı. Kaynak bağlantısına DOI eklemeyi deneyin.")
  }
  return NextResponse.json(result)
})

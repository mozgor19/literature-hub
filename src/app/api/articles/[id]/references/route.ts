import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { must, route } from "@/lib/api"
import { fetchReferences } from "@/lib/references"
import { extractArxivId, extractDoi } from "@/lib/identifiers"
import { normalizeDoi, normalizeTitle } from "@/lib/similarity"

export const maxDuration = 60

// GET — references of the article; those already in the library carry `article_id`.
export const GET = route<{ id: string }>(async ({ params: { id } }) => {
  const article = must(await supabase.from("articles").select("source_url, citation_count_source").eq("id", id).single())
  const arxivId = extractArxivId(article.source_url)
  const doi = extractDoi(article.source_url) ?? (arxivId ? `10.48550/arxiv.${arxivId}` : null)
  const workId = article.citation_count_source?.match(/^openalex:(W\d+)$/)?.[1] ?? null
  if (!doi && !workId) {
    return NextResponse.json(
      { error: "Referanslar için makalenin Kaynak URL alanında DOI veya arXiv bağlantısı olmalı" },
      { status: 422 }
    )
  }

  const [{ references, complete }, library] = await Promise.all([
    fetchReferences({ doi, workId }),
    supabase.from("articles").select("id, title, source_url").neq("id", id),
  ])
  const byDoi = new Map<string, string>()
  const byTitle = new Map<string, string>()
  for (const item of library.data ?? []) {
    const itemDoi = normalizeDoi(item.source_url)
    if (itemDoi) byDoi.set(itemDoi, item.id)
    byTitle.set(normalizeTitle(item.title), item.id)
  }
  return NextResponse.json({
    complete,
    references: references.map((ref) => ({
      ...ref,
      article_id: (ref.doi && byDoi.get(ref.doi)) || byTitle.get(normalizeTitle(ref.title)) || null,
    })),
  })
})

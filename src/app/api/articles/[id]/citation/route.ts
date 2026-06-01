import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"

function extractDoi(url: string | null): string | null {
  if (!url) return null
  const value = url.trim()

  try {
    const parsed = new URL(value)
    if (["doi.org", "dx.doi.org"].includes(parsed.hostname.toLowerCase())) {
      return cleanDoi(decodeURIComponent(parsed.pathname.replace(/^\/+/, "")))
    }
  } catch {
    // Not a URL; fall through to prefix/regex parsing.
  }

  const withoutPrefix = value.replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:)/i, "")
  if (/^10\.\d{4,9}\/\S+/i.test(withoutPrefix)) return cleanDoi(withoutPrefix)

  const match = value.match(/10\.\d{4,9}\/[^\s"'<>]+/i)
  if (match) return cleanDoi(match[0])
  return null
}

function cleanDoi(doi: string): string {
  return doi.trim().replace(/[.,;:)>\]]+$/, "")
}

async function fetchCitationCount(doi: string): Promise<{ count: number; source: string } | null> {
  try {
    const semanticScholarApiKey = process.env.SEMANTIC_SCHOLAR_API_KEY
    const ssRes = await fetch(
      `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(`DOI:${doi}`)}?fields=citationCount`,
      {
        headers: semanticScholarApiKey
          ? { Accept: "application/json", "x-api-key": semanticScholarApiKey }
          : { Accept: "application/json" },
        signal: AbortSignal.timeout(8000),
      }
    )
    if (ssRes.ok) {
      const data = await ssRes.json() as { citationCount?: number }
      if (typeof data.citationCount === "number") {
        return { count: data.citationCount, source: "semanticscholar" }
      }
    }
  } catch {
    // fall through to crossref
  }

  try {
    const params = new URLSearchParams({
      filter: `doi:https://doi.org/${doi}`,
      "per-page": "1",
      select: "cited_by_count",
    })
    if (process.env.CROSSREF_CONTACT_EMAIL) {
      params.set("mailto", process.env.CROSSREF_CONTACT_EMAIL)
    }
    const oaRes = await fetch(`https://api.openalex.org/works?${params}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    })
    if (oaRes.ok) {
      const data = await oaRes.json() as { results?: Array<{ cited_by_count?: number }> }
      const count = data.results?.[0]?.cited_by_count
      if (typeof count === "number") {
        return { count, source: "openalex" }
      }
    }
  } catch {
    // fall through to crossref
  }

  try {
    const contact = process.env.CROSSREF_CONTACT_EMAIL ?? "noreply@example.com"
    const crRes = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, {
      headers: { "User-Agent": `LiteratureHub/1.0 (mailto:${contact})` },
      signal: AbortSignal.timeout(8000),
    })
    if (crRes.ok) {
      const data = await crRes.json() as { message?: { "is-referenced-by-count"?: number } }
      const count = data?.message?.["is-referenced-by-count"]
      if (typeof count === "number") {
        return { count, source: "crossref" }
      }
    }
  } catch {
    // both failed
  }

  return null
}

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const { data: article } = await supabase
    .from("articles")
    .select("source_url")
    .eq("id", id)
    .single()

  if (!article) return NextResponse.json({ error: "Makale bulunamadı" }, { status: 404 })

  const doi = extractDoi(article.source_url)
  if (!doi) return NextResponse.json({ error: "DOI bulunamadı" }, { status: 422 })

  const result = await fetchCitationCount(doi)
  if (!result) return NextResponse.json({ error: "Atıf sayısı alınamadı" }, { status: 502 })

  const { data: updated, error } = await supabase
    .from("articles")
    .update({
      citation_count: result.count,
      citation_count_source: result.source,
      citation_count_updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("citation_count, citation_count_source, citation_count_updated_at")
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json(updated)
}

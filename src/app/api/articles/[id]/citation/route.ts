import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { extractArxivId, extractDoi } from "@/lib/identifiers"

function wordSimilarity(a: string, b: string): number {
  const words = (text: string) => new Set(
    text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((word) => word.length >= 4)
  )
  const aWords = words(a)
  const bWords = words(b)
  if (aWords.size === 0 || bWords.size === 0) return 0

  let shared = 0
  for (const word of aWords) {
    if (bWords.has(word)) shared++
  }

  return (2 * shared) / (aWords.size + bWords.size)
}

async function fetchSemanticScholarCitation(
  kind: "DOI" | "ARXIV",
  value: string
): Promise<{ count: number; source: string } | null> {
  try {
    const semanticScholarApiKey = process.env.SEMANTIC_SCHOLAR_API_KEY
    const ssRes = await fetch(
      `https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(`${kind}:${value}`)}?fields=citationCount`,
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
    // fall through to the next source
  }

  return null
}

async function fetchOpenAlexByFilter(filter: string): Promise<{ count: number; source: string } | null> {
  try {
    const params = new URLSearchParams({
      filter,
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
    // fall through to the next source
  }

  return null
}

async function fetchOpenAlexByTitle(title: string | null): Promise<{ count: number; source: string } | null> {
  if (!title || title.trim().length < 12) return null

  try {
    const params = new URLSearchParams({
      search: title,
      "per-page": "3",
      select: "cited_by_count,title",
    })
    if (process.env.CROSSREF_CONTACT_EMAIL) {
      params.set("mailto", process.env.CROSSREF_CONTACT_EMAIL)
    }
    const oaRes = await fetch(`https://api.openalex.org/works?${params}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    })
    if (oaRes.ok) {
      const data = await oaRes.json() as { results?: Array<{ cited_by_count?: number; title?: string | null }> }
      const match = (data.results ?? []).find((work) => work.title && wordSimilarity(title, work.title) >= 0.6)
      if (typeof match?.cited_by_count === "number") {
        return { count: match.cited_by_count, source: "openalex" }
      }
    }
  } catch {
    // fall through to the next source
  }

  return null
}

async function fetchCrossrefCitation(doi: string): Promise<{ count: number; source: string } | null> {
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
    // fall through to no result
  }

  return null
}

/**
 * Each source counts citations differently, so falling through to another one
 * whenever the first is rate-limited made the number jump on every refresh.
 * Once an article has a source, only that source may update its count.
 */
async function fetchFromKnownSource(
  source: string,
  input: { doi: string | null; arxivId: string | null; title: string | null }
): Promise<{ count: number; source: string } | null> {
  if (source === "semanticscholar") {
    return input.doi
      ? fetchSemanticScholarCitation("DOI", input.doi)
      : fetchSemanticScholarCitation("ARXIV", input.arxivId!)
  }
  if (source === "openalex") {
    if (input.doi) return fetchOpenAlexByFilter(`doi:https://doi.org/${input.doi}`)
    return (
      await fetchOpenAlexByFilter(`locations.landing_page_url:https://arxiv.org/abs/${input.arxivId}`) ??
      await fetchOpenAlexByFilter(`locations.landing_page_url:http://arxiv.org/abs/${input.arxivId}`) ??
      await fetchOpenAlexByTitle(input.title)
    )
  }
  return input.doi ? fetchCrossrefCitation(input.doi) : null
}

async function fetchCitationCount(input: {
  doi: string | null
  arxivId: string | null
  title: string | null
}): Promise<{ count: number; source: string } | null> {
  if (input.doi) {
    return (
      await fetchSemanticScholarCitation("DOI", input.doi) ??
      await fetchOpenAlexByFilter(`doi:https://doi.org/${input.doi}`) ??
      await fetchCrossrefCitation(input.doi)
    )
  }

  if (input.arxivId) {
    return (
      await fetchSemanticScholarCitation("ARXIV", input.arxivId) ??
      await fetchOpenAlexByFilter(`locations.landing_page_url:https://arxiv.org/abs/${input.arxivId}`) ??
      await fetchOpenAlexByFilter(`locations.landing_page_url:http://arxiv.org/abs/${input.arxivId}`) ??
      await fetchOpenAlexByTitle(input.title)
    )
  }

  return null
}

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { id } = await params

  const { data: article } = await supabase
    .from("articles")
    .select("source_url, title, citation_count, citation_count_source")
    .eq("id", id)
    .single()

  if (!article) return NextResponse.json({ error: "Makale bulunamadı" }, { status: 404 })

  const doi = extractDoi(article.source_url)
  const arxivId = extractArxivId(article.source_url)
  if (!doi && !arxivId) {
    return NextResponse.json({ error: "DOI veya arXiv ID bulunamadı" }, { status: 422 })
  }

  const input = { doi, arxivId, title: article.title }
  const knownSource = article.citation_count !== null ? article.citation_count_source : null
  const result = knownSource
    ? await fetchFromKnownSource(knownSource, input)
    : await fetchCitationCount(input)
  if (!result && knownSource) {
    return NextResponse.json(
      { error: "Atıf kaynağı şu an yanıt vermiyor; mevcut değer korundu. Biraz sonra tekrar deneyin." },
      { status: 502 }
    )
  }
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

import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { isAdmin } from "@/lib/permissions"

function extractDoi(url: string | null): string | null {
  if (!url) return null
  const match = url.match(/doi\.org\/([^?\s]+)/i)
  if (match) return match[1]
  if (/^10\.\d{4,}\/\S+/.test(url)) return url
  return null
}

async function fetchCitationCount(doi: string): Promise<{ count: number; source: string } | null> {
  try {
    const ssRes = await fetch(
      `https://api.semanticscholar.org/graph/v1/paper/DOI:${doi}?fields=citationCount`,
      { signal: AbortSignal.timeout(8000) }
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
    const contact = process.env.CONTACT_EMAIL ?? "mustafayapayzeka@gmail.com"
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
    .select("source_url, added_by")
    .eq("id", id)
    .single()

  if (!article) return NextResponse.json({ error: "Makale bulunamadı" }, { status: 404 })

  const canRefresh = isAdmin(session.user.email) || article.added_by === session.user.id
  if (!canRefresh) return NextResponse.json({ error: "Yalnızca makaleyi ekleyen kişi veya admin atıf sayısını yenileyebilir" }, { status: 403 })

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

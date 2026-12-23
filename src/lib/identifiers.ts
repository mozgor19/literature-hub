/** DOI and arXiv ID parsing for user-entered source links. */

export function extractDoi(url: string | null): string | null {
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

export function extractArxivId(url: string | null): string | null {
  if (!url) return null
  const value = url.trim()
  const patterns = [
    /arxiv\.org\/abs\/([a-z-]+(?:\.[A-Z]{2})?\/\d{7}(?:v\d+)?|\d{4}\.\d{4,5}(?:v\d+)?)/i,
    /arxiv\.org\/pdf\/([a-z-]+(?:\.[A-Z]{2})?\/\d{7}(?:v\d+)?|\d{4}\.\d{4,5}(?:v\d+)?)(?:\.pdf)?/i,
    /arXiv:\s*([a-z-]+(?:\.[A-Z]{2})?\/\d{7}(?:v\d+)?|\d{4}\.\d{4,5}(?:v\d+)?)/i,
  ]

  for (const pattern of patterns) {
    const match = value.match(pattern)
    if (match?.[1]) return match[1].replace(/v\d+$/i, "")
  }

  return null
}

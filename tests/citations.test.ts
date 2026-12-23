import { afterEach, describe, expect, it, vi } from "vitest"
import { isCitationStale, isSameWork, lookupCitation, nextCitation, pickByTitle, type CitedArticle } from "@/lib/citations"

const article = (over: Partial<CitedArticle> = {}): CitedArticle => ({
  id: "a", title: "Attention Is All You Need", year: 2017, source_url: "https://arxiv.org/abs/1706.03762v5",
  citation_count: null, citation_count_source: null, citation_count_updated_at: null, ...over,
})
const pinned = (count: number, updated = new Date().toISOString()) => article({
  citation_count: count, citation_count_source: "openalex-works:W1", citation_count_updated_at: updated,
})

function mockFetch(answer: (url: string) => { status: number; body?: unknown }) {
  const urls: string[] = []
  vi.stubGlobal("fetch", async (url: string) => {
    urls.push(url)
    const { status, body } = answer(url)
    return new Response(JSON.stringify(body ?? {}), { status })
  })
  return urls
}
afterEach(() => vi.unstubAllGlobals())

describe("lookupCitation", () => {
  it("resolves an arXiv link to its exact record", async () => {
    const urls = mockFetch(() => ({ status: 200, body: { id: "https://openalex.org/W9", cited_by_count: 5 } }))
    expect(await lookupCitation(article())).toEqual({ count: 5, source: "openalex-works:W9" })
    expect(urls).toHaveLength(1)
    expect(decodeURIComponent(urls[0])).toContain("/works/doi:10.48550/arXiv.1706.03762?")
  })
  it("asks only the pinned record", async () => {
    const urls = mockFetch(() => ({ status: 200, body: { id: "https://openalex.org/W1", cited_by_count: 7 } }))
    await lookupCitation(pinned(6))
    expect(urls).toHaveLength(1)
    expect(urls[0]).toContain("/works/W1?")
  })
  describe("a paper with a conference and a journal version", () => {
    const by = (...names: string[]) => names.map((display_name) => ({ author: { display_name } }))
    const conference = { id: "https://openalex.org/W1", title: "Access-Redundancy Tradeoffs", publication_year: 2023, cited_by_count: 2, authorships: by("V. Ramkumar", "N. Raviv") }
    const journal = { ...conference, id: "https://openalex.org/W2", title: "Access Redundancy Tradeoffs.", publication_year: 2024, cited_by_count: 6 }
    const namesake = { ...conference, id: "https://openalex.org/W3", cited_by_count: 90, authorships: by("A. Bishop") }

    it("counts the papers citing any version once", async () => {
      const urls = mockFetch((url) => ({ status: 200, body:
        url.includes("title.search") ? { results: [conference, journal, namesake] }
          : url.includes("cites") ? { meta: { count: 7 } } : conference }))
      expect(await lookupCitation(pinned(2))).toEqual({ count: 7, source: "openalex-works:W1+W2" })
      expect(decodeURIComponent(urls[2])).toContain("filter=cites:W1|W2&")
    })
    it("keeps the single record when the search is not available, and tries again later", async () => {
      mockFetch((url) => url.includes("title.search") ? { status: 429 } : { status: 200, body: conference })
      const found = await lookupCitation(pinned(2))
      expect(found).toEqual({ count: 2, source: "openalex:W1" })
      expect(isCitationStale(article({ citation_count: 2, citation_count_source: found!.source, citation_count_updated_at: new Date().toISOString() }))).toBe(true)
    })
    it("tells versions from other papers", () => {
      expect(isSameWork(conference, journal)).toBe(true)
      expect(isSameWork(conference, namesake)).toBe(false)
      expect(isSameWork(conference, { ...journal, title: "Improved Bounds on Access-Redundancy Tradeoffs" })).toBe(false)
      expect(isSameWork(conference, { ...journal, authorships: [] })).toBe(false)
    })
  })
  it("does not switch to another source during an outage", async () => {
    const urls = mockFetch(() => ({ status: 429 }))
    await expect(lookupCitation(article())).rejects.toThrow("429")
    expect(urls).toHaveLength(2) // one short retry
    expect(new Set(urls).size).toBe(1)
  })
  it("uses Crossref only when OpenAlex has no such paper", async () => {
    mockFetch((url) => url.includes("openalex")
      ? { status: 404 }
      : { status: 200, body: { message: { "is-referenced-by-count": 3 } } })
    expect(await lookupCitation(article({ source_url: "https://doi.org/10.1109/abc" })))
      .toEqual({ count: 3, source: "crossref:10.1109/abc" })
  })
})

describe("pickByTitle", () => {
  const work = (id: string, title: string, cited_by_count: number, publication_year: number) =>
    ({ id, title, cited_by_count, publication_year })
  it("accepts only the same title and year, whatever the order", () => {
    const works = [
      work("W2", "Attention Is All You Need In Speech Separation", 1077, 2021),
      work("W3", "Attention is all you need", 34, 2025),
      work("W4", "Attention is all you need.", 10, 2017),
      work("W1", "Attention Is All You Need", 10, 2018),
    ]
    expect(pickByTitle(works, "Attention Is All You Need", 2017)?.id).toBe("W1")
    expect(pickByTitle(works.reverse(), "Attention Is All You Need", 2017)?.id).toBe("W1")
    expect(pickByTitle(works, "Something else", null)).toBeNull()
  })
})

describe("stored count", () => {
  it("never goes down and keeps its source", () => {
    expect(nextCitation(pinned(10), { count: 8, source: "openalex:W1" })).toMatchObject({ citation_count: 10 })
    expect(nextCitation(pinned(10), { count: 12, source: "openalex:W1" })).toMatchObject({ citation_count: 12 })
    expect(nextCitation(pinned(10), null)).toMatchObject({ citation_count: 10, citation_count_source: "openalex-works:W1" })
  })
  it("replaces a count from an unpinned lookup, even with a lower one", () => {
    const legacy = article({ citation_count: 15, citation_count_source: "openalex" })
    expect(nextCitation(legacy, { count: 12, source: "openalex:W1" })).toMatchObject({ citation_count: 12 })
  })
  it("is final for 30 days", () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString()
    expect(isCitationStale(pinned(1, daysAgo(29)))).toBe(false)
    expect(isCitationStale(pinned(1, daysAgo(31)))).toBe(true)
    expect(isCitationStale(article())).toBe(true)
    expect(isCitationStale(article({ citation_count_updated_at: daysAgo(1) }))).toBe(false)
    expect(isCitationStale(article({ citation_count: 5, citation_count_source: "openalex", citation_count_updated_at: daysAgo(1) }))).toBe(true)
  })
})

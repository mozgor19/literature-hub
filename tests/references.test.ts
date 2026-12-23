import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fetchReferences } from "@/lib/references"

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "retry-after": "60" } })

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe("fetchReferences", () => {
  it("fetches the works one by one when the shared list quota is spent", async () => {
    vi.stubGlobal("fetch", async (input: string) => {
      const { pathname } = new URL(input)
      if (pathname === "/works") return json({}, 429)
      if (pathname === "/works/W1") return json({ referenced_works: ["https://openalex.org/W2", "https://openalex.org/W3"] })
      if (pathname === "/works/W2") return json({ id: "https://openalex.org/W2", title: "Old", publication_year: 1999 })
      return json({ id: "https://openalex.org/W3", title: "New", publication_year: 2020 })
    })
    expect((await fetchReferences({ doi: null, workId: "W1" })).map((r) => r.title)).toEqual(["New", "Old"])
  })
  it("moves on to Crossref, and reports a failure only when every source is out", async () => {
    let crossref = true
    vi.stubGlobal("fetch", async (input: string) => crossref && input.includes("crossref")
      ? json({ message: { reference: [{ "article-title": "From Crossref", year: "2001" }] } })
      : json({}, 429))
    expect(await fetchReferences({ doi: "10.1/a", workId: null })).toMatchObject([{ title: "From Crossref", year: 2001 }])
    crossref = false
    await expect(fetchReferences({ doi: "10.1/a", workId: null })).rejects.toThrow("Referans listesi")
  })
})

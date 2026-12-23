import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fetchReferences, parseArxivBibliography } from "@/lib/references"

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "retry-after": "60" } })

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

const crossrefItem = (DOI: string, title: string) => ({ DOI, title: [title], issued: { "date-parts": [[2010]] } })

describe("fetchReferences", () => {
  it("prefers the publisher's full list, in the paper's order", async () => {
    vi.stubGlobal("fetch", async (input: string) => {
      const url = new URL(input)
      if (url.pathname === "/works/W1") return json({ doi: "https://doi.org/10.1/a", referenced_works: ["https://openalex.org/W2"] })
      if (url.pathname === "/works/10.1%2Fa") return json({ message: { reference: [
        { key: "ref10", DOI: "10.1/J" }, { key: "ref2", "journal-title": "A Book &amp; More", author: "absil", year: "2009" },
        ...[1, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ key: `ref${n}`, unstructured: `R${n}` })),
      ] } })
      if (url.searchParams.get("filter") === "doi:10.1/j") return json({ message: { items: [crossrefItem("10.1/j", "Tenth <i>paper</i> &#x2013; x")] } })
      throw new Error(`unexpected ${input}`)
    })
    const { references, complete } = await fetchReferences({ doi: null, workId: "W1" })
    expect(complete).toBe(true)
    expect(references).toHaveLength(10)
    expect(references[1]).toMatchObject({ title: "A Book & More", year: 2009, url: null })
    expect(references[9]).toMatchObject({ title: "Tenth paper – x", year: 2010, url: "https://doi.org/10.1/j" })
  })
  it("fetches the works one by one when the shared list quota is spent", async () => {
    vi.stubGlobal("fetch", async (input: string) => {
      const { pathname } = new URL(input)
      if (pathname === "/works") return json({}, 429)
      if (pathname === "/works/W1") return json({ referenced_works: ["https://openalex.org/W2", "https://openalex.org/W3"] })
      if (pathname === "/works/W2") return json({ id: "https://openalex.org/W2", title: "Old", publication_year: 1999 })
      return json({ id: "https://openalex.org/W3", title: "New", publication_year: 2020 })
    })
    const { references, complete } = await fetchReferences({ doi: null, workId: "W1" })
    expect(references.map((r) => r.title)).toEqual(["New", "Old"])
    expect(complete).toBe(false)
  })
  it("works without OpenAlex, and reports a failure only when every source is out", async () => {
    let crossref = true
    vi.stubGlobal("fetch", async (input: string) => crossref && input.includes("crossref")
      ? json({ message: { reference: [{ "article-title": "From Crossref", year: "2001" }] } })
      : json({}, 429))
    expect((await fetchReferences({ doi: "10.1/a", workId: null })).references).toMatchObject([{ title: "From Crossref", year: 2001 }])
    crossref = false
    await expect(fetchReferences({ doi: "10.1/a", workId: null })).rejects.toThrow("Referans listesi")
  })
  it("continues without a rejected OpenAlex key", async () => {
    vi.stubEnv("OPENALEX_API_KEY", "wrong")
    vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
      if ("Authorization" in (init.headers as object)) return json({}, 401)
      return input.includes("/works/W1") ? json({ referenced_works: ["https://openalex.org/W2"] })
        : json({ results: [{ id: "https://openalex.org/W2", title: "Found" }] })
    })
    expect((await fetchReferences({ doi: null, workId: "W1" })).references).toMatchObject([{ title: "Found" }])
    vi.unstubAllEnvs()
  })
})

describe("parseArxivBibliography", () => {
  const item = (...blocks: string[]) =>
    `<li id="b" class="ltx_bibitem"><span class="ltx_tag ltx_tag_bibitem">[1]</span>${blocks.map((b) => `<span class="ltx_bibblock">${b}\n</span>`).join("\n")}</li>`
  it("reads both common styles", () => {
    expect(parseArxivBibliography([
      item("Jimmy Lei Ba and Geoffrey E Hinton.", "Layer normalization.", "<em>arXiv preprint arXiv:1607.06450</em>, 2016."),
      item("A. Author, “A quoted title,” in <em>Proc. X</em>, 2003, pp. 1–9."),
      item("Franz Aurenhammer", "Voronoi diagrams", "<em>ACM</em>, 23(3):345–405, 1991."),
      item("Only one line of text"),
      item("I. Loshchilov.", "Decoupled &lt;i&gt;weight&lt;/i&gt; decay, 2019."),
    ].join(""))).toEqual([
      { title: "Layer normalization", authors: "Jimmy Lei Ba and Geoffrey E Hinton", year: 2016, doi: "10.48550/arxiv.1607.06450", url: "https://doi.org/10.48550/arxiv.1607.06450" },
      { title: "A quoted title", authors: "A. Author", year: 2003, doi: null, url: null },
      { title: "Voronoi diagrams", authors: "Franz Aurenhammer", year: 1991, doi: null, url: null },
      { title: "Only one line of text", authors: null, year: null, doi: null, url: null },
      { title: "Decoupled weight decay", authors: "I. Loshchilov", year: 2019, doi: null, url: null },
    ])
    expect(parseArxivBibliography("<p>none</p>")).toEqual([])
  })
})

import { afterEach, describe, expect, it, vi } from "vitest"
import { bareName, findCompanyLogo, logoFile } from "@/lib/company-logo"

const claim = (value: string, over = {}) => ({ rank: "normal" as const, mainsnak: { datavalue: { value } }, ...over })
const industry = { P452: [claim("Q1")] }
afterEach(() => vi.unstubAllGlobals())

describe("company logos", () => {
  it("drops legal forms and abbreviations from names", () => {
    expect(["Apple Inc.", "Georgia Institute of Technology(Gatech)", "ASELSAN A.Ş.", "Foo Co., Ltd.", "Costco"].map(bareName))
      .toEqual(["Apple", "Georgia Institute of Technology", "ASELSAN", "Foo", "Costco"])
  })
  it("picks the current logo of an organisation", () => {
    expect(logoFile({ claims: { ...industry, P154: [
      claim("1980.svg", { qualifiers: { P582: [] } }), claim("Logo white.svg", { rank: "preferred" }), claim("Logo black.svg"),
    ] } })).toBe("Logo black.svg")
    expect(logoFile({ claims: { P154: [claim("band.svg")] } })).toBeNull()
  })
  it("ignores names that only start the same, and survives an outage", async () => {
    vi.stubGlobal("fetch", async (url: string) => new Response(JSON.stringify(url.includes("wbsearch")
      ? { search: [{ id: "Q1", label: "Tusass", match: { text: "Tusass" } }, { id: "Q2", label: "Turkish Aerospace Industries", match: { text: "TUSAŞ" } }] }
      : { entities: { Q2: { claims: { ...industry, P154: [claim("Tai logo.png")] } } } })))
    expect(await findCompanyLogo("TUSAŞ")).toBe("https://commons.wikimedia.org/wiki/Special:FilePath/Tai%20logo.png?width=250")
    vi.stubGlobal("fetch", async () => new Response("slow down", { status: 429 }))
    expect(await findCompanyLogo("TUSAŞ")).toBeNull()
  })
  it("waits once when Wikidata asks for it", async () => {
    const answers = [
      new Response("too many", { status: 429, headers: { "retry-after": "0.01" } }),
      Response.json({ search: [{ id: "Q1", label: "Acme" }] }),
      Response.json({ entities: { Q1: { claims: { ...industry, P154: [claim("Acme.svg")] } } } }),
    ]
    vi.stubGlobal("fetch", async () => answers.shift())
    expect(await findCompanyLogo("Acme")).toContain("Acme.svg")
  })
})

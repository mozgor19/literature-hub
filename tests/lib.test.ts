import { describe, expect, it } from "vitest"
import { providerError, sseData } from "@/lib/ai-compatible"
import { keyStatus, parseKeys } from "@/lib/ai-keys"
import { decryptKey, encryptKey } from "@/lib/secret-box"
import { fieldAncestry, fieldAncestryFlat, flattenFields } from "@/lib/fields"
import { keywordTags } from "@/lib/openalex"
import { toPaper } from "@/lib/paper-text"
import { libraryMatcher } from "@/lib/library-match"
import { joinTextItems, parsePdf } from "@/lib/parse-pdf"
import { extractKeywords } from "@/lib/pdf-metadata"
import { extractArxivId, extractDoi } from "@/lib/identifiers"
import { patentFields, slugify } from "@/lib/patents"
import { ilikeAny } from "@/lib/postgrest"
import { httpUrl, safeExternalUrl } from "@/lib/url"
import type { FieldWithChildren } from "@/types/database"

describe("AI key encryption", () => {
  it("round-trips, is salted and bound to the owner", () => {
    const a = encryptKey("sk-ant-secret", "user-1")
    expect(decryptKey(a, "user-1")).toBe("sk-ant-secret")
    expect(encryptKey("sk-ant-secret", "user-1")).not.toBe(a)
    expect(Buffer.from(a, "base64").toString("latin1")).not.toContain("secret")
    expect(() => decryptKey(a, "user-2")).toThrow()
    const tampered = Buffer.from(a, "base64")
    tampered[tampered.length - 1] ^= 1
    expect(() => decryptKey(tampered.toString("base64"), "user-1")).toThrow()
  })
})

describe("links", () => {
  it("drops script schemes and keeps the rest", () => {
    expect(safeExternalUrl(" java\nscript:alert(1)")).toBeNull()
    expect(safeExternalUrl("DATA:text/html,x")).toBeNull()
    expect(safeExternalUrl("10.1000/xyz")).toBe("10.1000/xyz")
    expect(httpUrl("ftp://a")).toBeNull()
    expect(httpUrl("https://a.b")).toBe("https://a.b")
  })
  it("reads DOI and arXiv IDs", () => {
    expect(extractDoi("https://doi.org/10.1000/xyz123.")).toBe("10.1000/xyz123")
    expect(extractArxivId("https://arxiv.org/pdf/1706.03762v7.pdf")).toBe("1706.03762")
    expect(extractDoi(null)).toBeNull()
  })
})

describe("search filter", () => {
  it("keeps commas, quotes and wildcards inside the value", () => {
    expect(ilikeAny(["title"], `a,b.eq."x"`)).toBe(`title.ilike."%a,b.eq.\\"x\\"%"`)
    expect(ilikeAny(["title"], "50%")).toBe(`title.ilike."%50\\\\%%"`)
  })
})

describe("patents", () => {
  it("makes URL-safe slugs", () => {
    expect(slugify("Otonom Sürüş & İHA")).toMatch(/^[a-z0-9-]+$/)
  })
  it("validates and normalises input", () => {
    expect(patentFields({ title: "T", patent_number: "us 1234567 b2" })).toMatchObject({
      patent_number: "US1234567B2", external_url: "https://patents.google.com/patent/US1234567B2",
    })
    expect(() => patentFields({ title: " " })).toThrow("başlığı")
    expect(() => patentFields({ title: "T", external_url: "javascript:x" })).toThrow("http")
    expect(() => patentFields({ title: "T", filing_date: "2024-13-45" })).toThrow("geçersiz")
  })
})

describe("field tree", () => {
  const node = (id: string, children: FieldWithChildren[] = []) => ({ id, name: id, children }) as unknown as FieldWithChildren
  const tree = [node("a", [node("b", [node("c")])]), node("d")]
  it("finds ancestors and flattens", () => {
    expect(fieldAncestry("c", tree)).toEqual(["a", "b", "c"])
    expect(fieldAncestry("x", tree)).toEqual([])
    expect(flattenFields(tree).map((f) => f.id)).toEqual(["a", "b", "c", "d"])
  })
})

describe("keywords", () => {
  it("reads a list that spans lines and joins split words", () => {
    const text = "Abstract\nSome text.\nKeywords: deep reinforcement learning, swarm systems, mean embeddings, neural net-\nworks, multi-agent\nsystems\n1. Introduction\nReinforcement learning, as"
    expect(extractKeywords(text)).toEqual([
      "deep reinforcement learning", "swarm systems", "mean embeddings", "neural networks", "multi-agent systems",
    ])
    expect(extractKeywords("No list in this paper.")).toEqual([])
  })
  it("keeps only relevant OpenAlex keywords, best first", () => {
    expect(keywordTags([
      { display_name: "Archaeology", score: 0.2 }, { display_name: "Swarm", score: 0.6 }, { display_name: "Robotics", score: 0.9 },
    ])).toEqual(["robotics", "swarm"])
    expect(keywordTags(undefined)).toEqual([])
  })
})

describe("field path", () => {
  it("runs from the top field to the given one and survives a cycle", () => {
    const flat = [{ id: "a", name: "A", parent_id: null }, { id: "b", name: "B", parent_id: "a" }]
    expect(fieldAncestryFlat("b", flat).map((f) => f.name)).toEqual(["A", "B"])
    const cycle = [{ id: "a", name: "A", parent_id: "b" }, { id: "b", name: "B", parent_id: "a" }]
    expect(fieldAncestryFlat("b", cycle)).toHaveLength(2)
  })
})

describe("AI providers", () => {
  it("still reads a Claude key stored before other providers existed", () => {
    expect(parseKeys("sk-ant-old")).toEqual({ active: "claude", keys: { claude: { key: "sk-ant-old" } } })
    const keys = { active: "gemini" as const, keys: { gemini: { key: "AQ.secret-WXYZ" } } }
    expect(parseKeys(JSON.stringify(keys))).toEqual(keys)
    expect(keyStatus(keys)).toEqual({ active: "gemini", keys: { gemini: { hint: "…WXYZ", model: "gemini-helium" } } })
  })
  it("explains errors without repeating the key", () => {
    const gemini = providerError("gemini", 400, '[{"error":{"code":400,"message":"Please pass a valid API key"}}]')
    expect([gemini.status, gemini.message]).toEqual([422, expect.stringContaining("geçersiz")])
    expect(providerError("openai", 401, '{"error":{"message":"Incorrect API key provided: sk-bad"}}').message).not.toContain("sk-bad")
    expect(providerError("openai", 429, '{"error":{"code":"insufficient_quota"}}').message).toContain("bakiye")
    expect(providerError("openrouter", 429, "not json").status).toBe(429)
  })
  it("reads events that are split anywhere", async () => {
    const bytes = new TextEncoder().encode(': ping\n\ndata: {"a":"ğ"}\r\n\ndata: [DONE]')
    const body = new ReadableStream<Uint8Array>({
      start(c) { for (const b of bytes) c.enqueue(new Uint8Array([b])); c.close() },
    })
    const events: string[] = []
    for await (const data of sseData(body)) events.push(data)
    expect(events).toEqual(['{"a":"ğ"}', "[DONE]"])
  })
})

describe("paper text", () => {
  const file = Buffer.from("pdf")
  it("keeps the text, or the file when the pages are scans", () => {
    expect(toPaper("Word  one\n\n\n\nTwo\0 " + "x".repeat(300), 1, file)).toMatchObject({ pdf: null, truncated: false, text: expect.stringMatching(/^Word one\n\nTwo x/) })
    expect(toPaper("\n\n 12 \n", 8, file)).toEqual({ text: "", truncated: false, pdf: file })
    expect(toPaper("", 8, Buffer.alloc(16_000_000)).pdf).toBeNull()
    expect(toPaper("a".repeat(500_000), 9, file)).toMatchObject({ truncated: true, pdf: null })
  })

  it("parses a small PDF given as a Buffer", async () => {
    const objects = [
      "<</Type/Catalog/Pages 2 0 R>>",
      "<</Type/Pages/Kids[3 0 R]/Count 1>>",
      "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
      "<</Length 36>>stream\nBT /F1 10 Tf 40 780 Td (Hello) Tj ET\nendstream",
      "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ]
    let body = "%PDF-1.4\n"
    const offsets = objects.map((object, i) => {
      const at = body.length
      body += `${i + 1} 0 obj\n${object}\nendobj\n`
      return `${String(at).padStart(10, "0")} 00000 n \n`
    })
    const start = body.length
    body += `xref\n0 6\n0000000000 65535 f \n${offsets.join("")}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`
    const { text, numpages } = await parsePdf(Buffer.from(body, "latin1"))
    expect([text.trim(), numpages]).toEqual(["Hello", 1])
  })
})

describe("joinTextItems", () => {
  const item = (str: string, x: number, y: number, width: number, size = 10) => ({ str, width, transform: [size, 0, 0, size, x, y] })
  it("keeps table cells apart and exponents attached", () => {
    expect(joinTextItems([
      item("39.2", 0, 100, 20), item("1.0", 60, 100, 15), item("·10", 76, 100, 15), item("20", 91, 104, 8, 7),
      item("x", 110, 100, 5), item("i", 115, 98, 3, 7), item("wo", 0, 88, 10), item("rd", 10, 88, 10),
    ])).toBe("39.2 1.0·10^20 x_i\nword")
  })
})

describe("libraryMatcher", () => {
  const find = libraryMatcher([
    { id: "a", title: "Access-Redundancy Tradeoffs in Quantized Linear Computations", source_url: "https://arxiv.org/abs/2305.06101v2" },
    { id: "b", title: "Covering Codes", source_url: "https://doi.org/10.1016/ABC" },
  ])
  it("matches by DOI, arXiv number and title", () => {
    expect(find({ title: "x", doi: "10.1016/abc" })).toBe("b")
    expect(find({ title: "x", doi: "10.48550/arxiv.2305.06101" })).toBe("a")
    expect(find({ title: "Access redundancy tradeoffs in quantized linear computations.", doi: null })).toBe("a")
    expect(find({ title: "V. Ramkumar, Access-redundancy tradeoffs in quantized linear computations, IEEE, 2024", doi: null })).toBe("a")
  })
  it("does not match a different paper with a similar title", () => {
    expect(find({ title: "Improved Bounds on Access-Redundancy Tradeoffs in Quantized Linear Computations", doi: null })).toBeNull()
    expect(find({ title: "Smith, Covering codes, 1997", doi: null })).toBeNull()
  })
})

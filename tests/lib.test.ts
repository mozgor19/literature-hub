import { describe, expect, it } from "vitest"
import { decryptKey, encryptKey } from "@/lib/ai"
import { fieldAncestry, flattenFields } from "@/lib/fields"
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

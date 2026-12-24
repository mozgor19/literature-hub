import { describe, expect, it } from "vitest"
import { hideTitles } from "@/lib/activity"
import { filterParams, parseFilters } from "@/lib/article-query"
import { safeCallback } from "@/lib/callback-url"
import { fileName } from "@/lib/collection"
import { decryptKey, encryptKey } from "@/lib/secret-box"
import { projectSpaceFields } from "@/components/projects/projectSpace"
import type { SpaceSummary } from "@/components/sharing/useMembers"

describe("hideTitles", () => {
  const entry = (over: object) => ({
    actor_id: "me", article_id: null as string | null, article: null as unknown,
    old_value: null as never, new_value: null as never, ...over,
  })
  it("leaves nothing that identifies an article the viewer can't see", () => {
    const secret = entry({ article_id: "a1", article: { title: "Sır" }, old_value: { title: "Sır", source_url: "https://doi.org/10.1/sir", field_id: "f" } })
    const [hidden] = hideTitles([secret], "other", new Set())
    expect(hidden).toEqual(entry({ old_value: { title: "Gizli makale" }, new_value: {} }))
    expect(hideTitles([secret], "other", new Set(["a1"]))[0]).toBe(secret)
  })
  it("shows a deleted private article only to the person who deleted it", () => {
    const deleted = entry({ old_value: { title: "Sır", restricted: true } })
    expect(JSON.stringify(hideTitles([deleted], "other", new Set()))).not.toContain("Sır")
    expect(hideTitles([deleted], "me", new Set())[0]).toBe(deleted)
  })
})

describe("safeCallback", () => {
  it("stays on this site", () => {
    expect(safeCallback("/join/abc?x=1")).toBe("/join/abc?x=1")
    for (const bad of ["https://evil.test/", "//evil.test", "/\\evil.test", "javascript:alert(1)", "", null, ["/a"]]) {
      expect(safeCallback(bad)).toBe("/")
    }
  })
})

describe("sharing filters", () => {
  it("survive the address bar", () => {
    const params = new URLSearchParams("visibility=restricted&space=s1&q=x")
    expect(Object.fromEntries(filterParams(parseFilters(params)))).toMatchObject({ visibility: "restricted", space: "s1", q: "x" })
  })
})

describe("secrets", () => {
  it("of one kind can't be read as another", () => {
    const token = encryptKey("refresh", "u1", "drive-tokens")
    expect(decryptKey(token, "u1", "drive-tokens")).toBe("refresh")
    expect(() => decryptKey(token, "u1", "central-drive")).toThrow()
    expect(() => decryptKey(token, "u1")).toThrow()
  })
})

describe("projectSpaceFields", () => {
  const space = (id: string, role: string | null) => ({ id, name: id, role }) as SpaceSummary
  it("offers only the user's own groups", () => {
    expect(projectSpaceFields([space("a", null)], {})).toEqual([])
    expect(projectSpaceFields([space("a", null), space("b", "member")], {})[0].options).toEqual([{ value: "b", label: "b" }])
  })
})

describe("fileName", () => {
  it("is valid on every system", () => {
    expect(fileName(' a/b:c?"d" .. ')).toBe("a b c d")
    expect(fileName("///")).toBe("adsiz")
    expect(fileName("x".repeat(300))).toHaveLength(100)
  })
})

import { describe, expect, it } from "vitest"
import { filterLoadedArticles, filterParams, parseFilters, type ArticlesResponse } from "@/lib/article-query"
import { fieldSubtree } from "@/lib/fields"
import { searchTags } from "@/lib/tag-search"
import type { FieldWithChildren } from "@/types/database"

const field = (id: string, children: FieldWithChildren[] = []) => ({ id, name: id, children }) as FieldWithChildren
const fields = [field("ai", [field("ml", [field("deep")])]), field("control")]

const row = (id: string, field_id: string, tags: string[] = []) =>
  ({ id, field_id, tags: tags.map((t) => ({ id: t })), normalized_authors: [], organizations: [] })
const base = {
  articles: [row("1", "deep", ["t1", "t2"]), row("2", "control", ["t1"]), row("3", "ai")], total: 3, page: 1, limit: 25,
} as unknown as ArticlesResponse
const filters = (query: string) => parseFilters(new URLSearchParams(query))
const ids = (query: string, from = base) => filterLoadedArticles(from, fields, filters(query))?.articles.map((a) => a.id)

describe("instant filtering", () => {
  it("includes sub-fields at any depth", () => {
    expect(fieldSubtree("ai", fields)).toEqual(["ai", "ml", "deep"])
    expect(ids("field_id=ai")).toEqual(["1", "3"])
    expect(ids("field_id=control")).toEqual(["2"])
  })
  it("requires every selected tag", () => {
    expect(ids("tags=t1")).toEqual(["1", "2"])
    expect(ids("tags=t1,t2")).toEqual(["1"])
  })
  it("gives up when the loaded list is not complete", () => {
    expect(ids("field_id=ai", { ...base, total: 40 })).toBeUndefined()
    expect(ids("field_id=ai&page=2")).toBeUndefined()
  })
})

it("filters survive the round trip through the URL", () => {
  const query = "field_id=a&tags=x%2Cy&q=pid&sort=year_desc&page=2"
  expect(parseFilters(filterParams(filters(query)))).toEqual(filters(query))
})

describe("searchTags", () => {
  const tags = [
    { name: "machine learning", article_count: 1 }, { name: "derin öğrenme", article_count: 2 },
    { name: "learning", article_count: 1 }, { name: "model-predictive control", article_count: 5 },
  ]
  const names = (query: string) => searchTags(tags, query).map((t) => t.name)
  it("puts the exact name first", () => expect(names("learning")).toEqual(["learning", "machine learning"]))
  it("folds Turkish letters and dashes", () => {
    expect(names("ogrenme")).toEqual(["derin öğrenme"])
    expect(names("predictive model")).toEqual(["model-predictive control"])
  })
  it("lists all by usage without a query", () => expect(names("")[0]).toBe("model-predictive control"))
})

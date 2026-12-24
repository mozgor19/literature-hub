import type { QueryClient } from "@tanstack/react-query"
import { fetchJson } from "@/lib/fetch-json"
import { fieldSubtree } from "@/lib/fields"
import type { ArticleWithRelations, FieldWithChildren } from "@/types/database"

export interface ArticleFilterValues {
  fieldId: string
  tags: string
  authors: string
  orgs: string
  yearMin: string
  yearMax: string
  q: string
  readStatus: string
  visibility: string
  /** Id of a group. */
  space: string
  sort: string
  page: number
}

export interface ArticlesResponse {
  articles: ArticleWithRelations[]
  total: number
  page: number
  limit: number
  read_status_counts?: { unread: number; reading: number; read: number }
}

const DEFAULT_SORT = "added_at_desc"

/** List filters from the page URL. */
export function parseFilters(params: URLSearchParams): ArticleFilterValues {
  const get = (key: string) => params.get(key) ?? ""
  return {
    fieldId: get("field_id"), tags: get("tags"), authors: get("authors"), orgs: get("orgs"),
    yearMin: get("year_min"), yearMax: get("year_max"), q: get("q"), readStatus: get("read_status"),
    visibility: get("visibility"), space: get("space"),
    sort: get("sort") || DEFAULT_SORT, page: Math.max(1, Number(get("page")) || 1),
  }
}

/** Query string for /api/articles. */
export function filterParams(f: ArticleFilterValues): URLSearchParams {
  const params = new URLSearchParams()
  const set = (key: string, value: string) => { if (value) params.set(key, value) }
  set("field_id", f.fieldId); set("tags", f.tags); set("authors", f.authors); set("orgs", f.orgs)
  set("year_min", f.yearMin); set("year_max", f.yearMax); set("q", f.q); set("read_status", f.readStatus)
  set("visibility", f.visibility); set("space", f.space)
  if (f.sort !== DEFAULT_SORT) params.set("sort", f.sort)
  params.set("page", String(f.page))
  return params
}

export function articlesQuery(filters: ArticleFilterValues) {
  return {
    queryKey: ["articles", filters],
    queryFn: () => fetchJson<ArticlesResponse>(`/api/articles?${filterParams(filters)}`),
  }
}

/**
 * The filtered list computed from the already loaded unfiltered one, to show
 * while the server answers. Only possible when that list is complete.
 */
export function filterLoadedArticles(
  base: ArticlesResponse | undefined,
  fields: FieldWithChildren[] | undefined,
  filters: ArticleFilterValues
): ArticlesResponse | undefined {
  if (!base || base.total > base.articles.length || filters.page !== 1) return undefined
  if (filters.fieldId && !fields) return undefined

  const inFields = filters.fieldId ? new Set(fieldSubtree(filters.fieldId, fields!)) : null
  const hasAll = (wanted: string, items: Array<{ id: string }>) =>
    wanted.split(",").filter(Boolean).every((id) => items.some((item) => item.id === id))
  const articles = base.articles.filter((a) =>
    (!inFields || inFields.has(a.field_id)) &&
    hasAll(filters.tags, a.tags) &&
    hasAll(filters.authors, a.normalized_authors) &&
    hasAll(filters.orgs, a.organizations))
  return { ...base, articles, total: articles.length }
}

export function instantArticles(client: QueryClient, filters: ArticleFilterValues): ArticlesResponse | undefined {
  const base = { ...filters, fieldId: "", tags: "", authors: "", orgs: "", page: 1 }
  return filterLoadedArticles(
    client.getQueryData<ArticlesResponse>(["articles", base]),
    client.getQueryData<FieldWithChildren[]>(["fields"]),
    filters
  )
}

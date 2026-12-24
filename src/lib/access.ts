import { ApiError, must } from "@/lib/api"
import { supabase } from "@/lib/supabase"

/**
 * Who may see what is decided in the database, by the visible_* functions of
 * migration 019. Every route reads articles, projects and groups through this
 * file; the service-role client itself would return private rows too.
 */

/** Matches no row: PostgREST has no "always false" filter. */
export const NO_ID = "00000000-0000-0000-0000-000000000000"

/** Codes for a function or table that does not exist. Any other error is an outage, not an old database. */
const MISSING = new Set(["PGRST202", "PGRST205", "42883", "42P01"])
const RECHECK_MS = 10_000

let probe: { ready: Promise<boolean>; at: number } | null = null

async function detectSharing(): Promise<boolean> {
  const { error } = await supabase.rpc("visible_articles", { viewer: NO_ID }, { get: true }).select("id").limit(1)
  if (!error) return true
  if (MISSING.has(error.code)) return false
  throw new Error(`Access check failed: ${error.message}`)
}

/** False until migration 019 is applied: everything is public then, as it was before. */
export async function sharingReady(): Promise<boolean> {
  if (!probe || (probe.at > 0 && Date.now() - probe.at > RECHECK_MS)) {
    const current = { ready: detectSharing(), at: 0 }
    probe = current
    current.ready.then(
      (ready) => { if (!ready) current.at = Date.now() },
      () => { if (probe === current) probe = null },
    )
  }
  return probe.ready
}

/** For everything that only exists since migration 019. */
export async function requireSharing(): Promise<void> {
  if (!await sharingReady()) throw new ApiError(503, "Bu özellik için veritabanı migration'ı (019) henüz uygulanmamış")
}

/**
 * A table reduced to the rows `viewer` may see. An object with a `select` method
 * rather than a query: a query is awaitable, so `await` would already run it.
 *
 * With a filter on an embedded table, select `*` besides it: PostgREST otherwise
 * looks for the filtered column among those of the function and fails.
 */
async function visibleRows<Table>(
  table: "articles" | "projects" | "spaces", viewer: string, wholeTable: () => Table
): Promise<Pick<Table, "select" & keyof Table>> {
  if (!await sharingReady()) return wholeTable()
  return {
    select: (columns?: string, options?: { count?: "exact"; head?: boolean }) =>
      supabase.rpc(`visible_${table}`, { viewer }, { ...options, get: true }).select(columns),
  } as Table
}

// The rows have the columns and relations of the table, so its types apply.
export const visibleArticles = (viewer: string) => visibleRows("articles", viewer, () => supabase.from("articles"))
export const visibleProjects = (viewer: string) => visibleRows("projects", viewer, () => supabase.from("projects"))
export const visibleSpaces = (viewer: string) => visibleRows("spaces", viewer, () => supabase.from("spaces"))

/** 404 for a hidden article too: that it exists is not disclosed. */
export async function requireArticle(viewer: string, id: string): Promise<void> {
  const { data, error } = await (await visibleArticles(viewer)).select("id").eq("id", id).maybeSingle()
  if (error) must({ data: null, error })
  if (!data) throw new ApiError(404, "Makale bulunamadı")
}

export async function requireProject(viewer: string, id: string): Promise<void> {
  const { data, error } = await (await visibleProjects(viewer)).select("id").eq("id", id).maybeSingle()
  if (error) must({ data: null, error })
  if (!data) throw new ApiError(404, "Proje bulunamadı")
}

/** Those of the given articles that `viewer` may see. */
export async function visibleArticleIds(viewer: string, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const rows = must(await (await visibleArticles(viewer)).select("id").in("id", ids))
  return new Set(rows.map((row) => row.id))
}

/** The user's reading progress on the articles they can (still) see. The list also works without it. */
export async function readStatuses(viewer: string): Promise<Array<{ article_id: string; status: string }>> {
  const { data, error } = await sharingReady()
    ? await supabase.rpc("visible_read_status", { viewer }, { get: true })
    : await supabase.from("article_read_status").select("article_id, status").eq("user_id", viewer)
  if (error) console.error("Reading progress failed:", error.message)
  return data ?? []
}

/** The members who may see an article. */
export async function articleAudience(articleId: string): Promise<Set<string>> {
  if (!await sharingReady()) {
    return new Set(must(await supabase.from("users").select("id")).map((u) => u.id))
  }
  return new Set(must(await supabase.rpc("article_audience", { target: articleId })).map((row) => row.user_id))
}

/** Tag, author or organization names with the number of articles `viewer` can see. */
export async function visibleNames(
  kind: "tags" | "authors" | "organizations", viewer: string,
  { ids, search, limit }: { ids?: string[]; search?: string; limit: number },
): Promise<Array<{ id: string; name: string; article_count: number }>> {
  if (!await sharingReady()) {
    const link = { tags: "article_tags", authors: "article_authors", organizations: "article_organizations" }[kind]
    let query = supabase.from(kind).select(`id, name, links:${link}(count)`).order("name").limit(limit)
    if (ids?.length) query = query.in("id", ids)
    if (search) query = query.ilike("name", search)
    const rows = must(await query) as unknown as Array<{ id: string; name: string; links: Array<{ count: number }> }>
    return rows.map(({ links, ...row }) => ({ ...row, article_count: links[0]?.count ?? 0 }))
  }
  let query = supabase.rpc(`visible_${kind}`, { viewer }, { get: true }).order("name").limit(limit)
  if (ids?.length) query = query.in("id", ids)
  if (search) query = query.ilike("name", search)
  return must(await query)
}

import { NextResponse } from "next/server"
import { supabase } from "@/lib/supabase"
import { sharingReady, visibleArticles, visibleProjects } from "@/lib/access"
import { ApiError, jsonBody, must, route, text } from "@/lib/api"
import { pick } from "@/lib/utils"
import type { DBArticle, Visibility } from "@/types/database"
import { canEditProject, parseProjectSpace, projectError, requireProjectEditor } from "@/lib/projects"

type Params = { id: string }

const MAX_SIMILAR = 5

/** What the page shows of an article; the abstract and the file's place in Drive stay on the server. */
const LIST_COLUMNS = [
  "id", "title", "authors", "year", "source_url", "git_repo_url", "drive_web_link", "drive_folder_path",
  "field_id", "field", "added_at", "visibility",
] as const

interface ProjectArticleRow extends DBArticle {
  visibility?: Visibility
  field: { id: string; name: string; parent_id: string | null } | null
  article_tags: Array<{ tags: { id: string; name: string } | null }>
  project_articles: Array<{ added_at: string }>
}

/** Other projects that use the same articles, those with the most in common first. */
async function similarProjects(projectId: string, articleIds: string[], userId: string) {
  if (articleIds.length === 0) return []
  const { data, error } = await (await visibleProjects(userId))
    .select("*, project_articles!inner(article_id)")
    .in("project_articles.article_id", articleIds).neq("id", projectId)
  if (error) {
    console.error("Similar projects failed:", error.message)
    return []
  }
  return data
    .map(({ id, name, project_articles }) => ({ id, name, shared: project_articles.length }))
    .sort((a, b) => b.shared - a.shared || a.name.localeCompare(b.name))
    .slice(0, MAX_SIMILAR)
}

export const GET = route<Params>(async ({ params: { id }, userId, admin }) => {
  const shared = await sharingReady()
  const projectColumns: string = `*, ${shared ? "space:spaces!space_id(id, name)," : ""} created_by_user:users!created_by(id, name, email)`
  const { data, error } = await (await visibleProjects(userId)).select(projectColumns).eq("id", id).maybeSingle()
  if (error) must({ data: null, error })
  if (!data) throw new ApiError(404, "Proje bulunamadı")
  const project = data as unknown as { created_by: string | null; space_id?: string | null }

  // The workspace tables are optional: without their migration the project
  // still loads, just without patents and reading list.
  const patentsPromise = supabase.from("project_patents").select("patent_id").eq("project_id", id)
    .then(async ({ data: links }) => {
      if (!links?.length) return []
      const { data } = await supabase
        .from("patents").select("id, title, patent_number, publication_date, external_url, drive_web_link")
        .in("id", links.map((l) => l.patent_id)).order("title")
      return data ?? []
    })
  const readingPromise = supabase.from("project_reading_items").select("article_id, is_done").eq("project_id", id)
  const articleColumns: string = `
    *,
    field:fields!field_id(id, name, parent_id),
    article_tags(tags(id, name)),
    project_articles!inner(added_at)`
  const articlesPromise = visibleArticles(userId)
    .then((visible) => visible.select(articleColumns).eq("project_articles.project_id", id))
  const totalPromise = supabase.from("project_articles").select("article_id", { count: "exact", head: true }).eq("project_id", id)

  const [articlesResult, patents, { data: reading }, { count }, can_edit] = await Promise.all([
    articlesPromise, patentsPromise, readingPromise, totalPromise, canEditProject(project, userId, admin),
  ])
  const readingState = new Map((reading ?? []).map((r) => [r.article_id, r.is_done ? "done" : "todo"]))
  const rows = must(articlesResult) as unknown as ProjectArticleRow[]
  const articles = rows
    .map(({ project_articles, ...article }) => ({
      ...pick(article, LIST_COLUMNS),
      tags: article.article_tags.map((at) => at.tags).filter(Boolean),
      added_to_project_at: project_articles[0].added_at,
      reading_state: readingState.get(article.id) ?? "none",
    }))
    .sort((a, b) => b.added_to_project_at.localeCompare(a.added_to_project_at))

  return NextResponse.json({
    ...project, articles, patents, can_edit,
    // Private articles that the viewer can't see: counted, so the list doesn't look complete.
    hidden_count: Math.max(0, (count ?? 0) - articles.length),
    similar: await similarProjects(id, articles.map((a) => a.id), userId),
  })
})

// PATCH { name, description, goals, space_id?, visibility? } — moving it to another group is up to its owner.
export const PATCH = route<Params>(async ({ request, params: { id }, userId, admin }) => {
  const project = await requireProjectEditor(id, userId, admin)
  const body = await jsonBody(request)
  const name = text(body.name, 200)
  if (!name) throw new ApiError(400, "Proje adı zorunludur")

  let space = {}
  if ("space_id" in body && await sharingReady()) {
    const visibility = body.space_id ? body.visibility === "public" ? "public" : "space" : "public"
    if ((body.space_id || null) !== project.space_id || visibility !== project.visibility) {
      if (project.created_by !== userId) throw new ApiError(403, "Projenin grubunu ve görünürlüğünü yalnızca oluşturan kişi değiştirebilir")
      space = body.space_id ? await parseProjectSpace(body, userId) : { space_id: null, visibility }
    }
  }
  const { error } = await supabase
    .from("projects")
    .update({
      name,
      ...("description" in body && { description: text(body.description, 5000) }),
      ...("goals" in body && { goals: text(body.goals, 5000) }),
      ...space,
    })
    .eq("id", id)
  if (error) return projectError(error)
  return NextResponse.json({ ok: true })
})

export const DELETE = route<Params>(async ({ params: { id }, userId, admin }) => {
  const { data: project, error } = await (await visibleProjects(userId)).select("*").eq("id", id).maybeSingle()
  if (error) must({ data: null, error })
  if (!project) throw new ApiError(404, "Proje bulunamadı")
  if (!admin && project.created_by !== userId) {
    throw new ApiError(403, "Bu projeyi yalnızca oluşturan kişi veya admin silebilir")
  }

  // Log before deletion
  await supabase.from("activity_log").insert({
    action_type: "project_delete",
    actor_id: userId,
    old_value: { project_id: id, name: project.name, ...(project.visibility === "space" && { restricted: true }) },
    new_value: {},
  })
  must(await supabase.from("projects").delete().eq("id", id).select("id"))
  return NextResponse.json({ ok: true })
})

import { visibleArticles, visibleProjects } from "@/lib/access"
import { ApiError, must } from "@/lib/api"
import { articlesToBibtex } from "@/lib/bibtex"
import { downloadDriveFile } from "@/lib/drive"
import { requireSpace } from "@/lib/spaces"
import { driveOf } from "@/lib/storage"
import { supabase } from "@/lib/supabase"
import { zipStream, type ZipEntry } from "@/lib/zip"
import type { DBArticle } from "@/types/database"

/** The articles and notes of a project or a group, for taking them out of the app. */
export interface Collection {
  name: string
  articles: DBArticle[]
  /** Markdown; empty when nobody wrote a note. */
  notes: string
}

export type CollectionKind = "projects" | "spaces"

const MAX_ARTICLES = 200

/** Only what `userId` may see themselves: hidden articles are left out. */
export async function loadCollection(kind: CollectionKind, id: string, userId: string): Promise<Collection> {
  const name = kind === "spaces" ? (await requireSpace(id, userId)).space.name : await projectName(id, userId)
  const [link, key] = kind === "spaces" ? ["space_articles", "space_id"] : ["project_articles", "project_id"]
  const columns: string = `*, ${link}!inner(${key})`
  const articles = must(await (await visibleArticles(userId))
    .select(columns).eq(`${link}.${key}`, id).order("title").limit(MAX_ARTICLES)) as unknown as DBArticle[]
  return { name, articles, notes: await notesOf(kind === "spaces" ? id : null, articles, userId) }
}

async function projectName(id: string, userId: string): Promise<string> {
  const { data, error } = await (await visibleProjects(userId)).select("name").eq("id", id).maybeSingle()
  if (error) must({ data: null, error })
  if (!data) throw new ApiError(404, "Proje bulunamadı")
  return data.name
}

/** The user's own notes and those written together, as one Markdown text. */
async function notesOf(spaceId: string | null, articles: DBArticle[], userId: string): Promise<string> {
  const ids = articles.map((a) => a.id)
  const [own, shared, group] = await Promise.all([
    supabase.from("article_notes").select("article_id, body").eq("user_id", userId).in("article_id", ids),
    supabase.from("shared_notes").select("article_id, space_id, body").in("article_id", ids),
    spaceId ? supabase.from("shared_notes").select("body").eq("space_id", spaceId).is("article_id", null).maybeSingle() : null,
  ])
  // Notes are an extra: without their tables (migrations 015 and 019) the export still works.
  const sections = articles.flatMap((article) => {
    const parts = [
      ...(shared.data ?? [])
        .filter((n) => n.article_id === article.id && (n.space_id === null || n.space_id === spaceId))
        .map((n) => ({ label: n.space_id ? "Grubun notu" : "Ortak not", body: n.body })),
      ...(own.data ?? []).filter((n) => n.article_id === article.id).map((n) => ({ label: "Notum", body: n.body })),
    ].filter((part) => part.body.trim())
    return parts.length > 0 ? [`## ${article.title}`, ...parts.map((part) => `### ${part.label}\n\n${part.body}`)] : []
  })
  const groupNote = group?.data?.body.trim()
  return [...(groupNote ? [`# Grup notu\n\n${groupNote}`] : []), ...sections].join("\n\n")
}

/** A file name that every system accepts. */
export function fileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100).replace(/[. ]+$/, "") || "adsiz"
}

export async function readPdf(article: DBArticle): Promise<Buffer> {
  return downloadDriveFile(article.drive_file_id, await driveOf(article))
}

/** The collection as a ZIP file that is written while it is being sent. */
export function zipResponse({ name, articles, notes }: Collection): Response {
  async function* entries(): AsyncGenerator<ZipEntry> {
    const text = (value: string) => new TextEncoder().encode(value)
    yield { name: "kaynakca.bib", data: text(articlesToBibtex(articles)) }
    if (notes) yield { name: "notlar.md", data: text(notes) }
    const missing: string[] = []
    for (const [index, article] of articles.entries()) {
      const pdf = await readPdf(article).catch((err) => {
        console.error(`Export without a PDF (Drive ID: ${article.drive_file_id}):`, err instanceof Error ? err.message : err)
        missing.push(article.title)
        return null
      })
      if (pdf) yield { name: `PDF/${String(index + 1).padStart(3, "0")} ${fileName(article.title)}.pdf`, data: pdf }
    }
    if (missing.length > 0) {
      yield { name: "EKSIK-DOSYALAR.txt", data: text(`Şu makalelerin PDF dosyası Drive'dan alınamadı:\n\n${missing.join("\n")}\n`) }
    }
  }
  return new Response(zipStream(entries()), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`${fileName(name)}.zip`)}`,
      "Cache-Control": "private, no-store",
    },
  })
}

import { Fragment, cache, Suspense } from "react"
import { notFound, redirect } from "next/navigation"
import { auth } from "@/auth"
import { sharingReady, visibleArticles, visibleProjects } from "@/lib/access"
import { pdfLinkLabel } from "@/lib/pdf-link"
import { supabase } from "@/lib/supabase"
import { SectionCard } from "@/components/ui/section-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { CommentSection } from "@/components/comments/CommentSection"
import { AlignLeft, StickyNote, ExternalLink, Calendar, User, FolderOpen, GitBranch, Building2 } from "lucide-react"
import Link from "next/link"
import { formatDate } from "@/lib/utils"
import { fieldAncestryFlat } from "@/lib/fields"
import { BibtexArticleButton } from "@/components/bibtex/BibtexArticleButton"
import { ReadStatusButton } from "@/components/articles/ReadStatusButton"
import { BackToListLink } from "@/components/articles/BackToListLink"
import { CitationRefreshButton } from "@/components/articles/CitationRefreshButton"
import { MoveArticleButton } from "@/components/articles/MoveArticleButton"
import { EditArticleButton } from "@/components/articles/EditArticleButton"
import { ArticleChat } from "@/components/ai/ArticleChat"
import { RecommendArticleButton } from "@/components/articles/RecommendArticleButton"
import { ShareArticleButton } from "@/components/sharing/ShareArticleButton"
import { NotesSection } from "@/components/articles/NotesSection"
import { SharedNotesSection } from "@/components/notes/SharedNotesSection"
import { ReferencesSection } from "@/components/articles/ReferencesSection"
import type { ReadStatus, Visibility } from "@/types/database"

interface ArticleDetail {
  id: string; title: string; authors: string; year: number | null; abstract: string | null
  source_url: string | null; notes: string | null; git_repo_url: string | null
  drive_web_link: string; added_at: string; added_by: string | null; field_id: string
  citation_count: number | null; citation_count_source: string | null; citation_count_updated_at: string | null
  /** Missing until migration 019. */
  visibility?: Visibility
  field: { id: string; name: string; parent_id: string | null } | null
  article_tags: Array<{ tags: { id: string; name: string } | null }>
  article_organizations: Array<{ organizations: { id: string; name: string } | null }>
  added_by_user: { name: string | null; email: string } | null
  article_authors: Array<{ position: number; author: { id: string; name: string; profile_url: string | null } | null }>
}

// Shared by the metadata and the page: one query per request. Null for a hidden article too.
const getArticle = cache(async (id: string, viewer: string): Promise<ArticleDetail | null> => {
  const columns: string = `
    ${await sharingReady() ? "visibility," : ""}
    id, title, authors, year, abstract, source_url, notes, git_repo_url,
    drive_web_link, added_at, added_by, field_id,
    citation_count, citation_count_source, citation_count_updated_at,
    field:fields!field_id(id, name, parent_id),
    article_tags(tags(id, name)),
    article_organizations(organizations!org_id(id, name)),
    added_by_user:users!added_by(id, name, email),
    article_authors(position, author:authors!author_id(id, name, profile_url))`
  const { data } = await (await visibleArticles(viewer)).select(columns).eq("id", id).maybeSingle()
  return data as unknown as ArticleDetail | null
})

/** The projects that use the article, as far as the viewer may see them. */
async function projectsUsing(articleId: string, viewer: string): Promise<Array<{ id: string; name: string }>> {
  const { data, error } = await (await visibleProjects(viewer))
    .select("*, project_articles!inner(article_id)")
    .eq("project_articles.article_id", articleId).order("name")
  if (error) console.error("Projects of an article failed:", error.message)
  return (data ?? []).map(({ id, name }) => ({ id, name }))
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const [session, { id }] = await Promise.all([auth(), params])
  const article = session?.user ? await getArticle(id, session.user.id) : null
  return { title: article ? `${article.title} – Literature Hub` : "Makale – Literature Hub" }
}

export default async function ArticleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [session, { id }] = await Promise.all([auth(), params])

  // The layout checks this too, but it renders at the same time as the page.
  if (!session?.user) redirect("/signin")
  const viewer = session.user.id

  const [article, readStatus, { data: allFields }, projects] = await Promise.all([
    getArticle(id, viewer),
    supabase.from("article_read_status").select("status").eq("user_id", viewer).eq("article_id", id).maybeSingle(),
    supabase.from("fields").select("id, name, parent_id, drive_folder_id"),
    projectsUsing(id, viewer),
  ])
  if (!article) notFound()

  const tags = article.article_tags.flatMap((at) => at.tags ?? [])
  const orgs = article.article_organizations.flatMap((ao) => ao.organizations ?? [])
  const myReadStatus = (readStatus.data?.status as ReadStatus | undefined) ?? "unread"
  const { field, added_by_user: addedBy } = article
  // Structured authors with optional ORCID profile links
  const structuredAuthors = article.article_authors
    .sort((a, b) => a.position - b.position)
    .flatMap((aa) => aa.author ?? [])

  const fieldPath = field ? fieldAncestryFlat(field.id, allFields ?? []) : []
  const driveFolderId = fieldPath.at(-1)?.drive_folder_id

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Back */}
      <BackToListLink />

      {/* Header */}
      <div className="space-y-3">
        <h1 className="text-2xl font-bold leading-snug">{article.title}</h1>
        {structuredAuthors.length > 0 ? (
          <p className="text-muted-foreground flex flex-wrap gap-x-1">
            {structuredAuthors.map((a, i) => (
              <span key={a.id} className="inline-flex items-center gap-0.5">
                {a.profile_url ? (
                  <a
                    href={a.profile_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline hover:text-foreground transition-colors"
                    title={`ORCID profili: ${a.name}`}
                  >
                    {a.name}
                  </a>
                ) : (
                  <span>{a.name}</span>
                )}
                {i < structuredAuthors.length - 1 && <span>,</span>}
              </span>
            ))}
          </p>
        ) : (
          <p className="text-muted-foreground">{article.authors}</p>
        )}

        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          {article.year && (
            <span className="flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5" />
              {article.year}
            </span>
          )}
          <span className="flex items-center gap-1">
            <FolderOpen className="h-3.5 w-3.5" />
            {fieldPath.length === 0 && "—"}
            {fieldPath.map((f, i) => (
              <Fragment key={f.id}>
                {i > 0 && "/"}
                <Link
                  href={`/articles?field_id=${f.id}`}
                  title={`${f.name} alanındaki makaleler`}
                  className="hover:underline hover:text-primary"
                >
                  {f.name}
                </Link>
              </Fragment>
            ))}
            {driveFolderId && (
              <a
                href={`https://drive.google.com/drive/folders/${driveFolderId}`}
                target="_blank"
                rel="noopener noreferrer"
                title="Klasörü Drive'da aç"
                aria-label="Klasörü Drive'da aç"
                className="hover:text-primary"
              >
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </span>
          {addedBy && (
            <span className="flex items-center gap-1">
              <User className="h-3.5 w-3.5" />
              {addedBy.name ?? addedBy.email} · {formatDate(article.added_at)}
            </span>
          )}
        </div>

        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <Link key={tag.id} href={`/articles?tags=${tag.id}`} title="Bu etiketteki makaleler">
                <Badge variant="secondary" className="text-xs hover:opacity-80 transition-opacity">
                  {tag.name}
                </Badge>
              </Link>
            ))}
          </div>
        )}

        {orgs.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            {orgs.map((org) => (
              <Badge key={org.id} variant="outline" className="text-xs">
                {org.name}
              </Badge>
            ))}
          </div>
        )}

        <CitationRefreshButton
          articleId={article.id}
          citationCount={article.citation_count ?? null}
          source={article.citation_count_source ?? null}
          updatedAt={article.citation_count_updated_at ?? null}
        />

        <div className="flex flex-wrap gap-2 pt-1 w-full">
          <Button asChild size="sm">
            <a href={article.drive_web_link} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="h-3.5 w-3.5" />
              {pdfLinkLabel(article.drive_web_link)}
            </a>
          </Button>
          {article.source_url && (
            <Button asChild size="sm" variant="outline">
              <a href={article.source_url} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-3.5 w-3.5" />
                Kaynak
              </a>
            </Button>
          )}
          {article.git_repo_url && (
            <Button asChild size="sm" variant="outline">
              <a href={article.git_repo_url} target="_blank" rel="noopener noreferrer">
                <GitBranch className="h-3.5 w-3.5" />
                Git Deposu
              </a>
            </Button>
          )}
          <BibtexArticleButton
            article={{
              title: article.title,
              authors: article.authors,
              year: article.year,
              source_url: article.source_url,
              organizations: orgs,
            }}
          />
          <ReadStatusButton articleId={article.id} initialStatus={myReadStatus} labelled />
          <EditArticleButton
            article={{
              id: article.id,
              title: article.title,
              authors: article.authors,
              year: article.year,
              abstract: article.abstract,
              source_url: article.source_url,
              notes: article.notes,
              git_repo_url: article.git_repo_url,
              tags,
            }}
            addedBy={article.added_by}
            currentUserId={session.user.id}
            isAdmin={session.user.isAdmin ?? false}
          />
          <MoveArticleButton
            articleId={article.id}
            articleTitle={article.title}
            currentFieldId={article.field_id}
          />
          <RecommendArticleButton articleId={article.id} />
          <ShareArticleButton articleId={article.id} visibility={article.visibility} />
        </div>
      </div>

      {article.abstract && (
        <SectionCard icon={AlignLeft} title="Özet">
          <p className="text-sm leading-relaxed">{article.abstract}</p>
        </SectionCard>
      )}

      {article.notes && (
        <SectionCard icon={StickyNote} title="Ekleyenin notu">
          <p className="text-sm leading-relaxed whitespace-pre-wrap">{article.notes}</p>
        </SectionCard>
      )}

      <ReferencesSection articleId={article.id} />

      {projects.length > 0 && (
        <SectionCard icon={FolderOpen} title="Bu makaleyi kullanan projeler" note={projects.length}>
          <ul className="flex flex-wrap gap-2">
            {projects.map((project) => (
              <li key={project.id}>
                <Link href={`/projects/${project.id}`}>
                  <Badge variant="outline" className="text-xs hover:bg-accent">{project.name}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      <NotesSection
        article={{ id: article.id, title: article.title, authors: article.authors, source_url: article.source_url }}
      />

      {article.visibility && <SharedNotesSection articleId={article.id} />}

      <ArticleChat articleId={article.id} />

      {/* Comments */}
      <Suspense fallback={<div className="text-sm text-muted-foreground">Tartışma yükleniyor…</div>}>
        <CommentSection
          articleId={article.id}
          currentUserId={viewer}
          isCurrentUserAdmin={session.user.isAdmin ?? false}
        />
      </Suspense>
    </div>
  )
}

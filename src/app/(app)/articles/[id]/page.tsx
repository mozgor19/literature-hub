import { Fragment, cache, Suspense } from "react"
import { notFound } from "next/navigation"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { CommentSection } from "@/components/comments/CommentSection"
import { ExternalLink, Calendar, User, FolderOpen, GitBranch, Building2 } from "lucide-react"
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
import { NotesSection } from "@/components/articles/NotesSection"
import { ReferencesSection } from "@/components/articles/ReferencesSection"
import type { ReadStatus } from "@/types/database"

// Shared by the metadata and the page: one query per request.
const getArticle = cache(async (id: string) => supabase
  .from("articles")
  .select(`
    id, title, authors, year, abstract, source_url, notes, git_repo_url,
    drive_web_link, drive_folder_path, added_at, added_by, field_id,
    citation_count, citation_count_source, citation_count_updated_at,
    field:fields!field_id(id, name, parent_id),
    article_tags(tags(id, name)),
    article_organizations(organizations!org_id(id, name)),
    added_by_user:users!added_by(id, name, email),
    article_authors(position, author:authors!author_id(id, name, profile_url))
  `)
  .eq("id", id)
  .single())

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { data } = await getArticle(id)
  return { title: data ? `${data.title} – Literature Hub` : "Makale – Literature Hub" }
}

export default async function ArticleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [session, { id }] = await Promise.all([auth(), params])

  const [{ data: article, error }, readStatus, { data: allFields }] = await Promise.all([
    getArticle(id),
    // This user's read status (server-side, scoped to the user)
    session?.user?.id
      ? supabase.from("article_read_status").select("status")
          .eq("user_id", session.user.id).eq("article_id", id).maybeSingle()
      : null,
    supabase.from("fields").select("id, name, parent_id, drive_folder_id"),
  ])

  if (error || !article) notFound()

  const tags = (article.article_tags ?? []).map((at: { tags: unknown }) => at.tags).filter(Boolean) as Array<{ id: string; name: string }>
  const orgs = (article.article_organizations ?? []).map((ao: { organizations: unknown }) => ao.organizations).filter(Boolean) as Array<{ id: string; name: string }>

  const myReadStatus = (readStatus?.data?.status as ReadStatus | undefined) ?? "unread"
  const field = article.field as { id: string; name: string; parent_id: string | null } | null
  const addedBy = article.added_by_user as { name: string | null; email: string } | null
  // Structured authors with optional ORCID profile links
  const structuredAuthors = ((article.article_authors ?? []) as Array<{ position: number; author: { id: string; name: string; profile_url: string | null } | null }>)
    .sort((a, b) => a.position - b.position)
    .map(aa => aa.author)
    .filter(Boolean) as Array<{ id: string; name: string; profile_url: string | null }>

  const fieldPath = field ? fieldAncestryFlat(field.id, allFields ?? []) : []
  const driveFolderId = fieldPath.at(-1)?.drive_folder_id

  return (
    <div className="max-w-3xl mx-auto space-y-8">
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
              Drive&apos;da Aç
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
          {session?.user && (
            <>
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
            </>
          )}
        </div>
      </div>

      <Separator />

      {/* Abstract */}
      {article.abstract && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Özet</h2>
          <p className="text-sm leading-relaxed text-foreground">{article.abstract}</p>
        </section>
      )}

      {/* Notes */}
      {article.notes && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Notlar</h2>
          <p className="text-sm leading-relaxed text-foreground whitespace-pre-wrap">{article.notes}</p>
        </section>
      )}

      <ReferencesSection articleId={article.id} />

      <Separator />

      <NotesSection
        article={{ id: article.id, title: article.title, authors: article.authors, source_url: article.source_url }}
      />

      <ArticleChat articleId={article.id} />

      <Separator />

      {/* Comments */}
      <Suspense fallback={<div className="text-sm text-muted-foreground">Tartışma yükleniyor…</div>}>
        <CommentSection
          articleId={article.id}
          currentUserId={session?.user.id ?? null}
          isCurrentUserAdmin={session?.user.isAdmin ?? false}
        />
      </Suspense>
    </div>
  )
}

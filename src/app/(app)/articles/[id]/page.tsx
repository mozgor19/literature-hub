import { Suspense } from "react"
import { notFound } from "next/navigation"
import { auth } from "@/auth"
import { supabase } from "@/lib/supabase"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { CommentSection } from "@/components/comments/CommentSection"
import { ArrowLeft, ExternalLink, Calendar, User, FolderOpen, GitBranch, Building2 } from "lucide-react"
import Link from "next/link"
import { formatDate } from "@/lib/utils"
import { buildFieldPathFlat } from "@/lib/fields"
import { BibtexArticleButton } from "@/components/bibtex/BibtexArticleButton"
import { ReadStatusButton } from "@/components/articles/ReadStatusButton"
import { CitationRefreshButton } from "@/components/articles/CitationRefreshButton"
import { MoveArticleButton } from "@/components/articles/MoveArticleButton"
import { EditArticleButton } from "@/components/articles/EditArticleButton"
import type { ReadStatus } from "@/types/database"

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { data } = await supabase.from("articles").select("title").eq("id", id).single()
  return { title: data ? `${data.title} – Literature Hub` : "Makale – Literature Hub" }
}

export default async function ArticleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [session, { id }] = await Promise.all([auth(), params])

  const { data: article, error } = await supabase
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
    .single()

  if (error || !article) notFound()

  const tags = (article.article_tags ?? []).map((at: { tags: unknown }) => at.tags).filter(Boolean) as Array<{ id: string; name: string }>
  const orgs = (article.article_organizations ?? []).map((ao: { organizations: unknown }) => ao.organizations).filter(Boolean) as Array<{ id: string; name: string }>

  // Fetch this user's read status for the article (server-side, scoped to user)
  let myReadStatus: ReadStatus = "unread"
  if (session?.user?.id) {
    const { data: rs } = await supabase
      .from("article_read_status")
      .select("status")
      .eq("user_id", session.user.id)
      .eq("article_id", id)
      .single()
    myReadStatus = (rs?.status as ReadStatus) ?? "unread"
  }
  const field = article.field as { id: string; name: string; parent_id: string | null } | null
  const addedBy = article.added_by_user as { name: string | null; email: string } | null
  // Structured authors with optional ORCID profile links
  const structuredAuthors = ((article.article_authors ?? []) as Array<{ position: number; author: { id: string; name: string; profile_url: string | null } | null }>)
    .sort((a, b) => a.position - b.position)
    .map(aa => aa.author)
    .filter(Boolean) as Array<{ id: string; name: string; profile_url: string | null }>

  const { data: allFields } = await supabase.from("fields").select("id, name, parent_id")
  const fieldPath = field ? buildFieldPathFlat(field.id, allFields ?? []) : "—"

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      {/* Back */}
      <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
        <Link href="/articles">
          <ArrowLeft className="h-4 w-4 mr-1" />
          Makale Listesi
        </Link>
      </Button>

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
            {fieldPath}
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
              <Badge key={tag.id} variant="secondary" className="text-xs">
                {tag.name}
              </Badge>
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
              <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
              Drive&apos;da Aç
            </a>
          </Button>
          {article.source_url && (
            <Button asChild size="sm" variant="outline">
              <a href={article.source_url} target="_blank" rel="noopener noreferrer">
                <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                Kaynak
              </a>
            </Button>
          )}
          {article.git_repo_url && (
            <Button asChild size="sm" variant="outline">
              <a href={article.git_repo_url} target="_blank" rel="noopener noreferrer">
                <GitBranch className="h-3.5 w-3.5 mr-1.5" />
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
            <ReadStatusButton articleId={article.id} initialStatus={myReadStatus} />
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
              }}
              addedBy={article.added_by}
              currentUserId={session.user.id}
              isAdmin={session.user.isAdmin ?? false}
            />
            <MoveArticleButton
              articleId={article.id}
              articleTitle={article.title}
              currentFieldId={article.field_id}
              addedBy={article.added_by ?? ""}
              currentUserId={session.user.id}
              isAdmin={session.user.isAdmin ?? false}
            />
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

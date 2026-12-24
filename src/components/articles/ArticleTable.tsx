"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useSession } from "next-auth/react"
import { useQueryClient } from "@tanstack/react-query"
import { ExternalLink, Copy, FolderPlus, Check, Trash2, AlertTriangle, Loader2, MessageSquare, GitBranch, ChevronUp, ChevronDown, ChevronsUpDown, Lock } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import { AddToProjectDialog } from "@/components/projects/AddToProjectDialog"
import { clearFilters } from "@/components/articles/useArticleFilters"
import { ReadStatusButton } from "@/components/articles/ReadStatusButton"
import { formatYear, truncate } from "@/lib/utils"
import { absoluteLink, pdfLinkLabel } from "@/lib/pdf-link"
import { Tooltip } from "@/components/ui/tooltip"
import type { ArticleWithRelations, DBTag, FieldWithChildren } from "@/types/database"
import { buildFieldPath } from "@/lib/fields"
import { fetchJson } from "@/lib/fetch-json"

interface Props {
  articles: ArticleWithRelations[]
  isLoading: boolean
  total: number
  page: number
  limit: number
  onPageChange: (p: number) => void
  sort: string
  onSortChange: (sort: string) => void
  /** True when the list is narrowed by any filter. */
  filtered?: boolean
  /** Makes tags clickable. */
  onTagClick?: (tagId: string) => void
  /** An extra button for each article. */
  rowAction?: (article: ArticleWithRelations) => React.ReactNode
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(absoluteLink(text))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <Tooltip content={copied ? "Kopyalandı!" : "PDF bağlantısını kopyala"}>
      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={copy}>
        {copied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5" />}
      </Button>
    </Tooltip>
  )
}

function PrivateMark({ article }: { article: ArticleWithRelations }) {
  if (article.visibility !== "restricted") return null
  return (
    <span title="Gizli: yalnızca seçilen kişiler ve gruplar görür">
      <Lock className="mr-1 inline h-3 w-3 text-amber-600" aria-label="Gizli" />
    </span>
  )
}

function CitationBadge({ count }: { count: number | null }) {
  if (count === null) return <span className="text-xs text-muted-foreground">—</span>
  return <span className="text-xs tabular-nums">{count.toLocaleString("tr-TR")}</span>
}

/** The first tags of an article; a click filters the list by that tag. */
function TagList({ tags, max, onTagClick }: { tags: DBTag[]; max: number; onTagClick?: (id: string) => void }) {
  if (tags.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1">
      {tags.slice(0, max).map((tag) => !onTagClick ? (
        <Badge key={tag.id} variant="secondary" className="text-xs px-1.5 py-0">{tag.name}</Badge>
      ) : (
        <button key={tag.id} type="button" title={`"${tag.name}" ile filtrele`} onClick={() => onTagClick(tag.id)}>
          <Badge variant="secondary" className="text-xs px-1.5 py-0 text-left hover:opacity-80 transition-opacity">
            {tag.name}
          </Badge>
        </button>
      ))}
      {tags.length > max && (
        <span title={tags.slice(max).map((tag) => tag.name).join(", ")}>
          <Badge variant="outline" className="text-xs px-1.5 py-0">+{tags.length - max}</Badge>
        </span>
      )}
    </div>
  )
}

function SortIcon({ col, sort }: { col: string; sort: string }) {
  if (sort === `${col}_desc`) return <ChevronDown className="h-3 w-3 ml-0.5 inline" />
  if (sort === `${col}_asc`) return <ChevronUp className="h-3 w-3 ml-0.5 inline" />
  return <ChevronsUpDown className="h-3 w-3 ml-0.5 inline opacity-40" />
}

export function ArticleTable({ articles, isLoading, total, page, limit, onPageChange, sort, onSortChange, filtered, onTagClick, rowAction }: Props) {
  const { data: allFields = [] } = useQuery<FieldWithChildren[]>({
    queryKey: ["fields"],
    queryFn: () => fetchJson("/api/fields"),
  })
  function toggleSort(col: string) {
    onSortChange(sort === `${col}_desc` ? `${col}_asc` : `${col}_desc`)
  }
  const { data: session } = useSession()
  const queryClient = useQueryClient()
  const [projectDialog, setProjectDialog] = useState<{ articleId: string; title: string } | null>(null)
  const [deleteDialog, setDeleteDialog] = useState<{ articleId: string; title: string; step: 1 | 2 } | null>(null)
  const [deletingArticleId, setDeletingArticleId] = useState<string | null>(null)
  const totalPages = Math.ceil(total / limit)

  const handleDelete = async () => {
    if (!deleteDialog) return

    setDeletingArticleId(deleteDialog.articleId)

    try {
      const res = await fetch(`/api/articles/${deleteDialog.articleId}`, { method: "DELETE" })
      const raw = await res.text()
      const data = raw
        ? JSON.parse(raw) as { error?: string; driveDeleted?: boolean; warning?: string; deletedSubfieldName?: string | null }
        : null

      if (!res.ok) {
        throw new Error(data?.error ?? "Makale silinemedi")
      }

      await queryClient.invalidateQueries({ queryKey: ["articles"] })
      await queryClient.invalidateQueries({ queryKey: ["project"] })
      await queryClient.invalidateQueries({ queryKey: ["fields"] })
      await queryClient.invalidateQueries({ queryKey: ["tags"] })
      await queryClient.invalidateQueries({ queryKey: ["activity-log"] })
      if (data?.driveDeleted === false) {
        toast.warning(data.warning ?? "Makale kaydı silindi, ancak Drive dosyası silinemedi")
      } else {
        toast.success("Makale ve Drive üzerindeki PDF silindi")
      }
      if (data?.deletedSubfieldName) {
        toast.info(`Boşalan "${data.deletedSubfieldName}" alt alanı da otomatik silindi`)
      }
      setDeleteDialog(null)
    } catch (err) {
      const message = err instanceof Error ? err.message : "Makale silinemedi"
      toast.error(message)
    } finally {
      setDeletingArticleId(null)
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    )
  }

  if (articles.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-2">
        <p className="text-lg font-medium">Makale bulunamadı</p>
        <p className="text-sm">
          {filtered ? "Bu filtrelere uyan makale yok" : "İlk makaleyi ekleyerek başlayın"}
        </p>
        {filtered ? (
          <Button className="mt-2" variant="outline" onClick={clearFilters}>Filtreleri Temizle</Button>
        ) : (
          <Button asChild className="mt-2" variant="outline">
            <Link href="/articles/new">+ Makale Ekle</Link>
          </Button>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="text-xs text-muted-foreground">
        {total} makaleden {(page - 1) * limit + 1}–{Math.min(page * limit, total)} arası gösteriliyor
      </div>

      {/* ── Mobile card list (< md) ── */}
      <div className="md:hidden space-y-2">
        {articles.map((article) => {
          const field = article.field as { id: string; name: string } | null
          const fieldPath = field ? (buildFieldPath(field.id, allFields) || field.name) : "—"
          const canDeleteArticle = session?.user?.isAdmin || article.added_by === session?.user?.id
          return (
            <div key={article.id} className="rounded-lg border bg-card p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <Link href={`/articles/${article.id}`} className="font-medium text-sm leading-snug hover:underline flex-1">
                  <PrivateMark article={article} />
                  {article.title}
                </Link>
                <span className="text-xs text-muted-foreground shrink-0">{formatYear(article.year)}</span>
              </div>
              <p className="text-xs text-muted-foreground">{truncate(article.authors, 60)}</p>
              {(article.organizations ?? []).length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {(article.organizations as { name: string }[]).map((o) => o.name).join(", ")}
                </p>
              )}
              <p className="text-xs text-muted-foreground">{fieldPath}</p>
              <TagList tags={article.tags} max={4} onTagClick={onTagClick} />
              <div className="flex items-center gap-1 pt-1">
                {article.citation_count !== null && (
                  <Badge variant="outline" className="text-xs px-1.5 h-6">
                    {article.citation_count.toLocaleString("tr-TR")} atıf
                  </Badge>
                )}
                {article.comment_count > 0 && (
                  <Badge variant="outline" className="text-xs px-1.5 h-6 gap-1">
                    <MessageSquare className="h-3 w-3" />{article.comment_count}
                  </Badge>
                )}
                <div className="ml-auto flex items-center gap-1">
                  <ReadStatusButton articleId={article.id} initialStatus={article.my_read_status} />
                  <Tooltip content="Projeye ekle">
                    <Button variant="ghost" size="icon" className="h-7 w-7"
                      onClick={() => setProjectDialog({ articleId: article.id, title: article.title })}>
                      <FolderPlus className="h-3.5 w-3.5" />
                    </Button>
                  </Tooltip>
                  {article.git_repo_url && (
                    <Tooltip content="Git deposunu aç">
                      <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
                        <a href={article.git_repo_url} target="_blank" rel="noopener noreferrer">
                          <GitBranch className="h-3.5 w-3.5" />
                        </a>
                      </Button>
                    </Tooltip>
                  )}
                  <Tooltip content={pdfLinkLabel(article.drive_web_link)}>
                    <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
                      <a href={article.drive_web_link} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  </Tooltip>
                  {rowAction?.(article)}
                  {canDeleteArticle && (
                    <Tooltip content="Makaleyi sil">
                      <Button variant="ghost" size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        onClick={() => setDeleteDialog({ articleId: article.id, title: article.title, step: 1 })}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </Tooltip>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* ── Desktop table (≥ md) ── */}
      <div className="hidden md:block rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[33%]">Başlık / Yazarlar</TableHead>
              <TableHead className="w-[7%] cursor-pointer select-none" onClick={() => toggleSort("year")}>
                Yıl <SortIcon col="year" sort={sort} />
              </TableHead>
              <TableHead className="w-[13%]">Alan</TableHead>
              <TableHead className="w-[18%]">Etiketler</TableHead>
              <TableHead className="w-[8%] cursor-pointer select-none" onClick={() => toggleSort("citation_count")}>
                Atıf <SortIcon col="citation_count" sort={sort} />
              </TableHead>
              <TableHead className="w-[9%]">Ekleyen</TableHead>
              <TableHead className="w-[12%] text-right">İşlemler</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {articles.map((article) => {
              const field = article.field as { id: string; name: string } | null
              const fieldPath = field ? (buildFieldPath(field.id, allFields) || field.name) : "—"
              const addedBy = article.added_by_user as { name: string | null; email: string } | null
              const canDeleteArticle =
                session?.user?.isAdmin || article.added_by === session?.user?.id

              return (
                <TableRow key={article.id}>
                  <TableCell>
                    <div className="space-y-0.5">
                      <Link href={`/articles/${article.id}`} className="font-medium text-sm leading-snug hover:underline">
                        <PrivateMark article={article} />
                        {article.title}
                      </Link>
                      <p className="text-xs text-muted-foreground">{truncate(article.authors, 60)}</p>
                      {(article.organizations ?? []).length > 0 && (
                        <p className="text-xs text-muted-foreground/70 italic">
                          {(article.organizations as { name: string }[]).map((o) => o.name).join(", ")}
                        </p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">{formatYear(article.year)}</TableCell>
                  <TableCell><span className="text-xs text-muted-foreground">{fieldPath}</span></TableCell>
                  <TableCell>
                    <TagList tags={article.tags} max={3} onTagClick={onTagClick} />
                  </TableCell>
                  <TableCell><CitationBadge count={article.citation_count ?? null} /></TableCell>
                  <TableCell>
                    <span className="text-xs text-muted-foreground">{addedBy?.name ?? addedBy?.email ?? "—"}</span>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center justify-end gap-1">
                      {article.comment_count > 0 && (
                        <Badge variant="outline" className="text-xs px-1.5 h-6 gap-1">
                          <MessageSquare className="h-3 w-3" />{article.comment_count}
                        </Badge>
                      )}
                      {article.project_count > 0 && (
                        <span title={`${article.project_count} projede kullanılıyor`}>
                          <Badge variant="outline" className="text-xs px-1.5 h-6">{article.project_count}P</Badge>
                        </span>
                      )}
                      <ReadStatusButton articleId={article.id} initialStatus={article.my_read_status} />
                      <Tooltip content="Projeye ekle">
                        <Button variant="ghost" size="icon" className="h-7 w-7"
                          onClick={() => setProjectDialog({ articleId: article.id, title: article.title })}>
                          <FolderPlus className="h-3.5 w-3.5" />
                        </Button>
                      </Tooltip>
                      {article.git_repo_url && (
                        <Tooltip content="Git deposu">
                          <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
                            <a href={article.git_repo_url} target="_blank" rel="noopener noreferrer">
                              <GitBranch className="h-3.5 w-3.5" />
                            </a>
                          </Button>
                        </Tooltip>
                      )}
                      <CopyButton text={article.drive_web_link} />
                      <Tooltip content={pdfLinkLabel(article.drive_web_link)}>
                        <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
                          <a href={article.drive_web_link} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                      </Tooltip>
                      {rowAction?.(article)}
                      {canDeleteArticle && (
                        <Tooltip content="Makaleyi sil">
                          <Button variant="ghost" size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            onClick={() => setDeleteDialog({ articleId: article.id, title: article.title, step: 1 })}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </Tooltip>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page - 1)}
            disabled={page <= 1}
          >
            Önceki
          </Button>
          <span className="text-sm text-muted-foreground">
            {page} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page + 1)}
            disabled={page >= totalPages}
          >
            Sonraki
          </Button>
        </div>
      )}

      {projectDialog && (
        <AddToProjectDialog
          articleId={projectDialog.articleId}
          articleTitle={projectDialog.title}
          open={true}
          onOpenChange={(open) => !open && setProjectDialog(null)}
        />
      )}

      <Dialog
        open={deleteDialog !== null}
        onOpenChange={(open) => {
          if (!open && deletingArticleId === null) setDeleteDialog(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          {deleteDialog && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {deleteDialog.step === 1 ? "Makaleyi sil?" : "Son onay"}
                </DialogTitle>
                <DialogDescription>
                  {deleteDialog.step === 1
                    ? `"${truncate(deleteDialog.title, 80)}" kaydını silmek üzeresiniz.`
                    : "Bu işlem geri alınamaz. Makale kaydı silinir ve PDF Google Drive üzerinden kalıcı olarak kaldırılır."}
                </DialogDescription>
              </DialogHeader>

              {deleteDialog.step === 2 && (
                <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <p>
                      Silme işlemi tamamlandığında proje bağlantıları da kaldırılır ve dosyayı
                      geri getirmek mümkün olmaz.
                    </p>
                  </div>
                </div>
              )}

              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setDeleteDialog(null)}
                  disabled={deletingArticleId !== null}
                >
                  Vazgeç
                </Button>
                {deleteDialog.step === 1 ? (
                  <Button
                    variant="destructive"
                    onClick={() => setDeleteDialog({ ...deleteDialog, step: 2 })}
                  >
                    Devam et
                  </Button>
                ) : (
                  <Button
                    variant="destructive"
                    onClick={handleDelete}
                    disabled={deletingArticleId !== null}
                  >
                    {deletingArticleId !== null && <Loader2 className="h-4 w-4 animate-spin" />}
                    Geri alınamaz, sil
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

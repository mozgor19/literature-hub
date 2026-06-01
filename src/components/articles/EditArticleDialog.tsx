"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { AuthorInput, parseAuthorsText, type SelectedAuthor } from "@/components/articles/AuthorInput"

interface ArticleData {
  id: string
  title: string
  authors: string
  year: number | null
  abstract: string | null
  source_url: string | null
  notes: string | null
  git_repo_url: string | null
}

interface Props {
  article: ArticleData
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function EditArticleDialog({ article, open, onOpenChange }: Props) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState(false)

  const [title, setTitle] = useState(article.title)
  const [authorList, setAuthorList] = useState<SelectedAuthor[]>(() => parseAuthorsText(article.authors))
  const [year, setYear] = useState(article.year?.toString() ?? "")
  const [abstract, setAbstract] = useState(article.abstract ?? "")
  const [sourceUrl, setSourceUrl] = useState(article.source_url ?? "")
  const [notes, setNotes] = useState(article.notes ?? "")
  const [gitRepoUrl, setGitRepoUrl] = useState(article.git_repo_url ?? "")

  // Reset form when dialog opens
  useEffect(() => {
    if (open) {
      setTitle(article.title)
      setAuthorList(parseAuthorsText(article.authors))
      setYear(article.year?.toString() ?? "")
      setAbstract(article.abstract ?? "")
      setSourceUrl(article.source_url ?? "")
      setNotes(article.notes ?? "")
      setGitRepoUrl(article.git_repo_url ?? "")
    }
  }, [open, article])

  const handleSave = async () => {
    if (!title.trim()) { toast.error("Başlık zorunludur"); return }
    if (authorList.length === 0) { toast.error("En az bir yazar ekleyin"); return }

    setSaving(true)
    try {
      const existingIds = authorList.filter((a) => a.id !== null).map((a) => a.id as string)
      const newNames = authorList.filter((a) => a.id === null).map((a) => a.name)

      const res = await fetch(`/api/articles/${article.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          year: year ? Number(year) : null,
          abstract: abstract || null,
          source_url: sourceUrl || null,
          notes: notes || null,
          git_repo_url: gitRepoUrl || null,
          author_ids: existingIds,
          new_author_names: newNames,
        }),
      })
      const data = await res.json() as { error?: string }
      if (!res.ok) { toast.error(data.error ?? "Kayıt başarısız"); return }

      toast.success("Makale güncellendi")
      onOpenChange(false)
      await queryClient.invalidateQueries({ queryKey: ["articles"] })
      router.refresh()
    } catch {
      toast.error("Bir hata oluştu")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Makaleyi Düzenle</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Başlık <span className="text-destructive">*</span></Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>

          <div className="space-y-2">
            <Label>Yazarlar <span className="text-destructive">*</span></Label>
            <AuthorInput value={authorList} onChange={setAuthorList} />
          </div>

          <div className="space-y-2">
            <Label>Yıl</Label>
            <Input
              type="number"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder="2024"
              min={1900}
              max={2100}
            />
          </div>

          <div className="space-y-2">
            <Label>Özet</Label>
            <Textarea value={abstract} onChange={(e) => setAbstract(e.target.value)} rows={4} />
          </div>

          <div className="space-y-2">
            <Label>Kaynak URL / DOI</Label>
            <Input value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://doi.org/..." />
          </div>

          <div className="space-y-2">
            <Label>Git Repo URL</Label>
            <Input value={gitRepoUrl} onChange={(e) => setGitRepoUrl(e.target.value)} placeholder="https://github.com/..." />
          </div>

          <div className="space-y-2">
            <Label>Notlar</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>İptal</Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Kaydet
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { BookText, FolderOpen, FolderPlus, Globe, Loader2, Lock, NotebookPen, Settings, X } from "lucide-react"
import { toast } from "sonner"
import { ArticleTable } from "@/components/articles/ArticleTable"
import { ExportButton } from "@/components/export/ExportButton"
import { SharedNote } from "@/components/notes/SharedNote"
import { AttachDialog } from "@/components/projects/AttachDialog"
import { ProjectList } from "@/components/projects/ProjectList"
import { SpaceMembers, type SpaceMember } from "@/components/spaces/SpaceMembers"
import { SPACE_FIELDS } from "@/components/spaces/spaceFields"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { FormDialog, type FormField } from "@/components/ui/form-dialog"
import { PageShell } from "@/components/ui/page-shell"
import { SectionCard } from "@/components/ui/section-card"
import { Tooltip } from "@/components/ui/tooltip"
import { filterParams, parseFilters, type ArticlesResponse } from "@/lib/article-query"
import { fetchJson, sendJson } from "@/lib/fetch-json"
import type { ArticleWithRelations, SpaceRole, SpaceVisibility } from "@/types/database"

export interface SpaceData {
  id: string
  name: string
  description: string | null
  visibility: SpaceVisibility
  /** Whose Drive keeps the group's private files; null is the app's own closed folder. */
  drive_user_id: string | null
  role: SpaceRole | null
  members: SpaceMember[]
  invite: { token: string; expires_at: string } | null
}

export function SpaceDetail({ id }: { id: string }) {
  const { data: space, isLoading, error } = useQuery<SpaceData, Error>({
    queryKey: ["space", id],
    queryFn: () => fetchJson(`/api/spaces/${id}`),
  })
  const [settings, setSettings] = useState(false)

  return (
    <PageShell
      title={space?.name ?? "Grup"} subtitle={space?.description} back={{ href: "/spaces", label: "Gruplar" }}
      isLoading={isLoading} error={error}
      action={space && (
        <div className="flex flex-wrap gap-2">
          <ExportButton kind="spaces" id={id} name={space.name} />
          {space.role === "manager" && (
            <Button variant="outline" size="sm" onClick={() => setSettings(true)}><Settings className="h-4 w-4" />Ayarlar</Button>
          )}
        </div>
      )}
    >
      {space && (
        <>
          <p className="-mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
            {space.visibility === "public"
              ? <><Globe className="h-3.5 w-3.5" />Herkes görebilir, üyeler ekleme yapar</>
              : <><Lock className="h-3.5 w-3.5" />Yalnızca üyeler görür</>}
          </p>
          <SpaceArticles space={space} />
          <SectionCard icon={FolderOpen} title="Projeler">
            <ProjectList spaceId={id} canCreate={!!space.role} />
          </SectionCard>
          <SectionCard icon={NotebookPen} title="Grup notu" note="birlikte yazılır">
            <SharedNote spaceId={id} placeholder="Toplantı notları, yapılacaklar, okuma sırası… Markdown ve LaTeX yazabilirsiniz." />
          </SectionCard>
          <SpaceMembers space={space} />
          {settings && <SpaceSettings space={space} onClose={() => setSettings(false)} />}
        </>
      )}
    </PageShell>
  )
}

function SpaceArticles({ space }: { space: SpaceData }) {
  const { data: session } = useSession()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [sort, setSort] = useState("added_at_desc")
  const [attaching, setAttaching] = useState(false)
  const filters = { ...parseFilters(new URLSearchParams({ space: space.id })), sort, page }
  const { data, isLoading } = useQuery<ArticlesResponse>({
    queryKey: ["articles", "space", space.id, page, sort],
    queryFn: () => fetchJson(`/api/articles?${filterParams(filters)}`),
    placeholderData: keepPreviousData,
  })
  // Which of the search results are already in the group.
  const { data: ids } = useQuery<Set<string>>({
    queryKey: ["space", space.id, "article-ids"],
    queryFn: async () => new Set(
      (await fetchJson<ArticlesResponse>(`/api/articles?space=${space.id}&limit=100`)).articles.map((a) => a.id)
    ),
    enabled: attaching,
  })

  const refresh = () => Promise.all([["articles"], ["space", space.id], ["spaces"]]
    .map((queryKey) => queryClient.invalidateQueries({ queryKey })))

  const remove = async (article: ArticleWithRelations) => {
    if (!confirm(`"${article.title}" gruptan çıkarılsın mı? Makalenin kendisi silinmez.`)) return
    try {
      await sendJson(`/api/spaces/${space.id}/articles?article_id=${article.id}`, "DELETE")
      toast.success("Makale gruptan çıkarıldı")
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Çıkarılamadı")
    }
  }

  return (
    <SectionCard
      icon={BookText} title="Makaleler" note={data?.total}
      action={space.role && (
        <>
          <Button size="sm" variant="outline" onClick={() => setAttaching(true)}><FolderPlus className="h-4 w-4" />Havuzdan ekle</Button>
          <Button size="sm" asChild><Link href={`/articles/new?space=${space.id}`}>+ Yeni makale</Link></Button>
        </>
      )}
    >
      {data?.total === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {space.role ? "Henüz makale yok. Havuzdan seçin ya da yeni bir PDF yükleyin." : "Görebileceğiniz bir makale yok."}
        </p>
      ) : (
        <ArticleTable
          articles={data?.articles ?? []} isLoading={isLoading} total={data?.total ?? 0}
          page={page} limit={data?.limit ?? 25} onPageChange={setPage}
          sort={sort} onSortChange={(next) => { setSort(next); setPage(1) }}
          rowAction={(article) => (space.role === "manager" || (space.role && article.added_by === session?.user?.id)) && (
            <Tooltip content="Gruptan çıkar">
              <Button
                variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive"
                aria-label="Gruptan çıkar" onClick={() => remove(article)}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </Tooltip>
          )}
        />
      )}
      {attaching && (
        <AttachDialog
          kind="articles" owner={{ type: "spaces", id: space.id }} attachedIds={ids ?? new Set()}
          onClose={() => { setAttaching(false); void refresh() }}
        />
      )}
    </SectionCard>
  )
}

const MINE = "mine"

function SpaceSettings({ space, onClose }: { space: SpaceData; onClose: () => void }) {
  const { data: session } = useSession()
  const queryClient = useQueryClient()
  const [deleting, setDeleting] = useState(false)
  const initialDrive = space.drive_user_id === null ? "" : space.drive_user_id === session?.user?.id ? MINE : "other"
  const stored: Record<string, string | null> = {
    name: space.name, description: space.description, visibility: space.visibility === "public" ? "public" : "",
  }
  const fields: FormField[] = [
    ...SPACE_FIELDS.map((field) => ({ ...field, initial: stored[field.name] })),
    {
      name: "drive", label: "Gizli PDF'ler nerede dursun?", type: "select", initial: initialDrive,
      placeholder: "Uygulamanın kapalı klasöründe",
      options: [
        { value: MINE, label: "Benim Google Drive'ımda" },
        ...(initialDrive === "other" ? [{ value: "other", label: "Bir üyenin Google Drive'ında" }] : []),
      ],
      hint: "Bundan sonra eklenen gizli makaleler için geçerlidir. Kendi Drive'ınız için önce Profil sayfasından bağlanın.",
    },
  ]

  const save = async ({ drive, ...values }: Record<string, string>) => {
    await sendJson(`/api/spaces/${space.id}`, "PATCH", {
      ...values, visibility: values.visibility === "public" ? "public" : "members",
      ...(drive !== initialDrive && { use_my_drive: drive === MINE }),
    })
    await Promise.all([["space", space.id], ["spaces"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    toast.success("Grup güncellendi")
  }

  if (deleting) return <DeleteSpaceDialog space={space} onClose={onClose} />
  return (
    <FormDialog
      title="Grup Ayarları" fields={fields} onSubmit={save} onClose={onClose}
      extra={(
        <Button type="button" variant="ghost" className="text-destructive hover:text-destructive sm:mr-auto" onClick={() => setDeleting(true)}>
          Grubu sil
        </Button>
      )}
    />
  )
}

function DeleteSpaceDialog({ space, onClose }: { space: SpaceData; onClose: () => void }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)

  const remove = async () => {
    setBusy(true)
    try {
      await sendJson(`/api/spaces/${space.id}`, "DELETE")
      toast.success("Grup silindi")
      router.push("/spaces")
      await Promise.all([["spaces"], ["projects"], ["articles"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Grup silinemedi")
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>&quot;{space.name}&quot; silinsin mi?</DialogTitle>
          <DialogDescription>
            Grup, üyelikleri ve grup notları kalıcı olarak silinir. Makaleler ve projeler silinmez; ama yalnızca bu
            gruba açık olanları artık sadece ekleyen kişi görür.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Vazgeç</Button>
          <Button variant="destructive" onClick={remove} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Geri alınamaz, sil
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

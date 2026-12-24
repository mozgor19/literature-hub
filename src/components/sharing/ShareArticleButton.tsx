"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Globe, Loader2, Lock } from "lucide-react"
import { toast } from "sonner"
import { AudienceFields, type Audience } from "@/components/sharing/AudienceFields"
import { useMembers, useSpaces } from "@/components/sharing/useMembers"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip } from "@/components/ui/tooltip"
import { fetchJson, sendJson } from "@/lib/fetch-json"
import type { Visibility } from "@/types/database"

interface SharingData { visibility: Visibility; user_ids: string[]; space_ids: string[]; can_change: boolean }

/** Shows whether an article is private and lets its owner choose who sees it. */
export function ShareArticleButton({ articleId, visibility }: { articleId: string; visibility?: Visibility }) {
  const [open, setOpen] = useState(false)
  if (!visibility) return null // before migration 019
  const Icon = visibility === "restricted" ? Lock : Globe
  return (
    <>
      <Tooltip content="Kimler görebilir?">
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setOpen(true)}>
          <Icon className="h-3.5 w-3.5" />
          {visibility === "restricted" ? "Gizli" : "Herkese açık"}
        </Button>
      </Tooltip>
      {open && <ShareDialog articleId={articleId} onClose={() => setOpen(false)} />}
    </>
  )
}

function ShareDialog({ articleId, onClose }: { articleId: string; onClose: () => void }) {
  const { data, error } = useQuery<SharingData, Error>({
    queryKey: ["sharing", articleId],
    queryFn: () => fetchJson(`/api/articles/${articleId}/sharing`),
    staleTime: 0, gcTime: 0, // the form must start from what is stored now
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Kimler görebilir?</DialogTitle>
          <DialogDescription>
            {data && !data.can_change
              ? "Bunu yalnızca makaleyi ekleyen kişi değiştirebilir."
              : "Seçiminiz listeleri, PDF'i, yorumları ve yapay zekâ sohbetini de kapsar."}
          </DialogDescription>
        </DialogHeader>
        {error ? <p className="text-sm text-muted-foreground">{error.message}</p>
          : !data ? <Skeleton className="h-40 w-full" />
          : data.can_change ? <ShareForm articleId={articleId} initial={data} onClose={onClose} />
          : <SharedWith sharing={data} />}
      </DialogContent>
    </Dialog>
  )
}

function SharedWith({ sharing }: { sharing: SharingData }) {
  const { data: spaces = [] } = useSpaces()
  const { data: members = [] } = useMembers()
  const names = (ids: string[], items: Array<{ id: string; name: string }>) =>
    items.filter((item) => ids.includes(item.id)).map((item) => item.name).join(", ")
  const groups = names(sharing.space_ids, spaces)
  const people = names(sharing.user_ids, members)
  return (
    <div className="space-y-2 text-sm">
      <p>{sharing.visibility === "public" ? "Uygulamadaki herkes görür." : "Ekleyen kişi, siz ve aşağıdakiler görür."}</p>
      {groups && <p><span className="font-medium">Gruplar: </span>{groups}</p>}
      {people && <p><span className="font-medium">Kişiler: </span>{people}</p>}
    </div>
  )
}

function ShareForm({ articleId, initial, onClose }: { articleId: string; initial: SharingData; onClose: () => void }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState(false)
  const [audience, setAudience] = useState<Audience>({
    visibility: initial.visibility, userIds: initial.user_ids, spaceIds: initial.space_ids,
  })

  const save = async () => {
    setSaving(true)
    try {
      await sendJson(`/api/articles/${articleId}/sharing`, "PUT", {
        visibility: audience.visibility, user_ids: audience.userIds, space_ids: audience.spaceIds,
      })
      await Promise.all([["articles"], ["spaces"], ["fields"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
      toast.success(audience.visibility === "public" ? "Makaleyi artık herkes görebilir" : "Makaleyi yalnızca seçtikleriniz görebilir")
      router.refresh()
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Kaydedilemedi")
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <AudienceFields value={audience} onChange={setAudience} />
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={saving}>İptal</Button>
        <Button onClick={save} disabled={saving}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {saving ? "Kaydediliyor…" : "Kaydet"}
        </Button>
      </DialogFooter>
    </>
  )
}

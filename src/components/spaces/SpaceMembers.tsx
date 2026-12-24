"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useSession } from "next-auth/react"
import { useQueryClient } from "@tanstack/react-query"
import { Check, Copy, Link2, Loader2, LogOut, MoreHorizontal, Share2, UserPlus, UsersRound } from "lucide-react"
import { toast } from "sonner"
import { CheckList } from "@/components/sharing/CheckList"
import { useMembers } from "@/components/sharing/useMembers"
import type { SpaceData } from "@/components/spaces/SpaceDetail"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { SectionCard } from "@/components/ui/section-card"
import { sendJson } from "@/lib/fetch-json"
import { formatDate } from "@/lib/utils"
import type { SpaceRole } from "@/types/database"

export interface SpaceMember { id: string; name: string; image: string | null; role: SpaceRole }

const failed = (err: unknown) => toast.error(err instanceof Error ? err.message : "İşlem başarısız")

export function SpaceMembers({ space }: { space: SpaceData }) {
  const router = useRouter()
  const { data: session } = useSession()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const me = session?.user?.id
  const manager = space.role === "manager"
  const refresh = () => Promise.all([["space", space.id], ["spaces"], ["articles"]]
    .map((queryKey) => queryClient.invalidateQueries({ queryKey })))

  const setRole = async (member: SpaceMember, role: SpaceRole) => {
    try {
      await sendJson(`/api/spaces/${space.id}/members`, "PATCH", { user_id: member.id, role })
      await refresh()
    } catch (err) { failed(err) }
  }

  const remove = async (member: SpaceMember) => {
    const leaving = member.id === me
    if (!confirm(leaving
      ? "Gruptan ayrılırsanız gruba özel makaleleri artık göremezsiniz. Ayrılmak istiyor musunuz?"
      : `${member.name} gruptan çıkarılsın mı? Gruba özel makaleleri artık göremez.`)) return
    try {
      await sendJson(`/api/spaces/${space.id}/members?user_id=${member.id}`, "DELETE")
      if (leaving) router.push("/spaces")
      await refresh()
    } catch (err) { failed(err) }
  }

  return (
    <SectionCard
      icon={UsersRound} title="Üyeler" note={space.members.length}
      action={(
        <>
          {space.role && (
            <Button size="sm" variant="ghost" onClick={() => remove({ id: me ?? "", name: "", image: null, role: "member" })}>
              <LogOut className="h-4 w-4" />Gruptan ayrıl
            </Button>
          )}
          {manager && <Button size="sm" variant="outline" onClick={() => setAdding(true)}><UserPlus className="h-4 w-4" />Kişi ekle</Button>}
        </>
      )}
    >
      {manager && <Invite space={space} onChange={refresh} />}
      <ul className="divide-y rounded-md border">
        {space.members.map((member) => (
          <li key={member.id} className="flex items-center gap-3 px-3 py-2">
            {member.image
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={member.image} alt="" referrerPolicy="no-referrer" className="h-7 w-7 rounded-full" />
              : <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-medium">{member.name[0]?.toUpperCase()}</span>}
            <span className="min-w-0 flex-1 truncate text-sm">{member.name}{member.id === me && " (siz)"}</span>
            {member.role === "manager" && <Badge variant="secondary" className="text-xs">Yönetici</Badge>}
            {manager && member.id !== me && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`${member.name} için işlemler`}>
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setRole(member, member.role === "manager" ? "member" : "manager")}>
                    {member.role === "manager" ? "Yöneticiliğini kaldır" : "Yönetici yap"}
                  </DropdownMenuItem>
                  <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => remove(member)}>
                    Gruptan çıkar
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </li>
        ))}
      </ul>
      {adding && <AddMembers space={space} onDone={refresh} onClose={() => setAdding(false)} />}
    </SectionCard>
  )
}

/** A link that lets anyone who has it join; the manager can close it at any time. */
function Invite({ space, onChange }: { space: SpaceData; onChange: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const link = space.invite && `${window.location.origin}/join/${space.invite.token}`

  const send = async (method: "POST" | "DELETE") => {
    setBusy(true)
    try {
      await sendJson(`/api/spaces/${space.id}/invite`, method)
      await onChange()
    } catch (err) { failed(err) } finally { setBusy(false) }
  }

  const copy = async () => {
    await navigator.clipboard.writeText(link!)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  // Closing the share sheet rejects the promise; that is not an error.
  const share = () => navigator.share({ title: `${space.name} – Literature Hub`, url: link! }).catch(() => {})

  if (!link) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed p-3">
        <p className="text-sm text-muted-foreground">Arkadaşlarınız bir bağlantıya tıklayıp gruba katılabilir.</p>
        <Button size="sm" onClick={() => send("POST")} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
          Davet bağlantısı oluştur
        </Button>
      </div>
    )
  }
  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
      <div className="flex flex-wrap gap-2">
        <Input readOnly value={link} aria-label="Davet bağlantısı" className="h-9 min-w-48 flex-1 text-xs" onFocus={(e) => e.target.select()} />
        <Button size="sm" onClick={copy}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? "Kopyalandı" : "Kopyala"}
        </Button>
        {"share" in navigator && <Button size="sm" variant="outline" onClick={share}><Share2 className="h-4 w-4" />Gönder</Button>}
      </div>
      <p className="text-xs text-muted-foreground">
        Bağlantıyı alan herkes gruba katılabilir. {formatDate(space.invite!.expires_at)} tarihine kadar geçerli.{" "}
        <button type="button" className="text-primary hover:underline" disabled={busy} onClick={() => send("POST")}>Yenile</button>
        {" · "}
        <button type="button" className="text-primary hover:underline" disabled={busy} onClick={() => send("DELETE")}>Kapat</button>
      </p>
    </div>
  )
}

function AddMembers({ space, onDone, onClose }: { space: SpaceData; onDone: () => Promise<unknown>; onClose: () => void }) {
  const { data: users = [], isLoading } = useMembers()
  const [selected, setSelected] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const candidates = users.filter((user) => !space.members.some((m) => m.id === user.id))

  const add = async () => {
    setSaving(true)
    try {
      await sendJson(`/api/spaces/${space.id}/members`, "POST", { user_ids: selected })
      await onDone()
      onClose()
    } catch (err) { failed(err) } finally { setSaving(false) }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Gruba kişi ekle</DialogTitle>
          <DialogDescription>Uygulamaya daha önce girmiş kişiler. Diğerlerine davet bağlantısını gönderin.</DialogDescription>
        </DialogHeader>
        <CheckList
          label="Kişiler" items={candidates} selected={selected} onChange={setSelected}
          empty={isLoading ? "Yükleniyor…" : "Eklenecek başka kişi yok"}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>İptal</Button>
          <Button onClick={add} disabled={saving || selected.length === 0}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Ekle
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

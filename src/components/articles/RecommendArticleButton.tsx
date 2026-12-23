"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Loader2, Share2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Tooltip } from "@/components/ui/tooltip"
import { fetchJson, sendJson } from "@/lib/fetch-json"

/** Recommend the article to other members; they get a notification. */
export function RecommendArticleButton({ articleId }: { articleId: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Tooltip content="Başka bir araştırmacıya öner">
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setOpen(true)}>
          <Share2 className="h-3.5 w-3.5" />
          Öner
        </Button>
      </Tooltip>
      {open && <RecommendDialog articleId={articleId} onClose={() => setOpen(false)} />}
    </>
  )
}

function RecommendDialog({ articleId, onClose }: { articleId: string; onClose: () => void }) {
  const [selected, setSelected] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  const { data: users = [], isLoading, error } = useQuery<Array<{ id: string; name: string }>, Error>({
    queryKey: ["users"],
    queryFn: () => fetchJson("/api/users"),
  })

  const send = async () => {
    setSending(true)
    try {
      const { sent } = await sendJson<{ sent: number }>(`/api/articles/${articleId}/recommend`, "POST", { user_ids: selected })
      toast.success(sent > 0 ? `Makale ${sent} kişiye önerildi` : "Bu kişilere zaten önermiştiniz")
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gönderilemedi")
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Makaleyi Öner</DialogTitle>
          <DialogDescription>Seçtiğiniz kişilere bildirim gönderilir.</DialogDescription>
        </DialogHeader>
        <ul className="max-h-72 overflow-y-auto rounded-md border divide-y">
          {users.map((user) => (
            <li key={user.id}>
              <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-accent">
                <Checkbox
                  checked={selected.includes(user.id)}
                  onCheckedChange={(checked) => setSelected((prev) =>
                    checked === true ? [...prev, user.id] : prev.filter((id) => id !== user.id)
                  )}
                />
                {user.name}
              </label>
            </li>
          ))}
          {users.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-muted-foreground">
              {error ? error.message : isLoading ? "Yükleniyor…" : "Başka üye yok"}
            </li>
          )}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={sending}>İptal</Button>
          <Button onClick={send} disabled={sending || selected.length === 0}>
            {sending && <Loader2 className="h-4 w-4 animate-spin" />}
            Öner
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

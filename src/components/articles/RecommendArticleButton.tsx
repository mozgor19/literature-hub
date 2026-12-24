"use client"

import { useState } from "react"
import { Loader2, Share2 } from "lucide-react"
import { toast } from "sonner"
import { CheckList } from "@/components/sharing/CheckList"
import { useMembers } from "@/components/sharing/useMembers"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Tooltip } from "@/components/ui/tooltip"
import { sendJson } from "@/lib/fetch-json"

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
  const { data: users = [], isLoading, error } = useMembers()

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
        <CheckList
          label="Kişiler" items={users} selected={selected} onChange={setSelected}
          empty={error ? error.message : isLoading ? "Yükleniyor…" : "Başka üye yok"}
        />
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

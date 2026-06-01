"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { FieldWithChildren } from "@/types/database"
import { buildFieldPath } from "@/lib/fields"

function flattenFields(fields: FieldWithChildren[], depth = 0): Array<{ id: string; label: string }> {
  return fields.flatMap((f) => [
    { id: f.id, label: "  ".repeat(depth) + (depth > 0 ? "↳ " : "") + f.name },
    ...flattenFields(f.children, depth + 1),
  ])
}

interface Props {
  articleId: string
  articleTitle: string
  currentFieldId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
}

export function MoveArticleDialog({ articleId, articleTitle, currentFieldId, open, onOpenChange, onSuccess }: Props) {
  const router = useRouter()
  const [targetFieldId, setTargetFieldId] = useState("")
  const [moving, setMoving] = useState(false)

  const queryClient = useQueryClient()
  const { data: fields = [] } = useQuery<FieldWithChildren[]>({
    queryKey: ["fields"],
    queryFn: () => fetch("/api/fields").then((r) => r.json()),
    enabled: open,
  })

  const flatFields = flattenFields(fields).filter((f) => f.id !== currentFieldId)
  const selectedBreadcrumb = targetFieldId ? buildFieldPath(targetFieldId, fields) : ""

  const handleMove = async () => {
    if (!targetFieldId) return
    setMoving(true)
    try {
      const res = await fetch(`/api/articles/${articleId}/move`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field_id: targetFieldId }),
      })
      const data = await res.json() as { error?: string }
      if (!res.ok) { toast.error(data.error ?? "Taşıma başarısız"); return }
      toast.success("Makale yeni alana taşındı")
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["articles"] }),
        queryClient.invalidateQueries({ queryKey: ["activity-log"] }),
      ])
      // Refresh server component (article detail page shows updated field breadcrumb)
      router.refresh()
      onSuccess()
      onOpenChange(false)
    } finally {
      setMoving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Makaleyi Farklı Alana Taşı</DialogTitle>
          <DialogDescription className="truncate">{articleTitle}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Select value={targetFieldId} onValueChange={setTargetFieldId}>
            <SelectTrigger>
              <SelectValue placeholder="Hedef alan seçin...">
                {targetFieldId ? (selectedBreadcrumb || "Alan seçildi") : "Hedef alan seçin..."}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {flatFields.map(({ id, label }) => (
                <SelectItem key={id} value={id} className="font-mono text-sm">{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            PDF dosyası da otomatik olarak hedef alanın Drive klasörüne taşınır. Dosya ID ve bağlantısı değişmez.
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>İptal</Button>
          <Button disabled={!targetFieldId || moving} onClick={handleMove}>
            {moving && <Loader2 className="h-4 w-4 animate-spin" />}
            Taşı
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

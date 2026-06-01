"use client"

import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog"

interface Preview {
  directArticleCount: number
  directChildCount: number
  totalArticleCount: number
  parentFieldName: string
  ownCount: number
  can_execute_directly: boolean
  otherOwners: Array<{ user_id: string; name: string | null; email: string; count: number }>
}

interface Props {
  fieldId: string
  fieldName: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
}

export function MoveUpDeleteDialog({ fieldId, fieldName, open, onOpenChange, onSuccess }: Props) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [step, setStep] = useState<"loading" | "preview" | "confirm" | "done">("loading")
  const [preview, setPreview] = useState<Preview | null>(null)
  const [confirmation, setConfirmation] = useState("")
  const [submitting, setSubmitting] = useState(false)

  const load = async () => {
    setStep("loading")
    setPreview(null)
    setConfirmation("")
    const res = await fetch(`/api/fields/${fieldId}/move-up-delete`)
    const data = await res.json() as Preview & { error?: string }
    if (!res.ok) { toast.error(data.error ?? "Önizleme yüklenemedi"); onOpenChange(false); return }
    setPreview(data)
    setStep("preview")
  }

  // Controlled dialog: Radix does NOT fire onOpenChange(true) when `open` changes externally,
  // so we use useEffect to trigger load/reset on every open/close transition.
  useEffect(() => {
    if (open) {
      load()
    } else {
      setStep("loading")
      setPreview(null)
      setConfirmation("")
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const handleExecute = async () => {
    if (!preview) return
    setSubmitting(true)
    try {
      const res = await fetch(`/api/fields/${fieldId}/move-up-delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation }),
      })
      const data = await res.json() as { status?: string; error?: string; pending_action_id?: string }
      if (!res.ok) { toast.error(data.error ?? "İşlem başarısız"); return }
      if (data.status === "pending_approval") {
        toast.success("Onay isteği diğer kullanıcılara gönderildi. Hepsi onayladığında işlem otomatik gerçekleşecek.")
      } else {
        toast.success(`"${fieldName}" alanı içeriğiyle birlikte "${preview.parentFieldName}" alanına taşındı ve silindi.`)
        // Invalidate all affected caches
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["fields"] }),
          queryClient.invalidateQueries({ queryKey: ["articles"] }),
          queryClient.invalidateQueries({ queryKey: ["activity-log"] }),
        ])
        router.refresh()
        onSuccess()
      }
      onOpenChange(false)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Taşı ve Sil — &quot;{fieldName}&quot;</DialogTitle>
          <DialogDescription>
            Bu işlem geri alınamaz. İçerik üst alana taşınır, Drive dosyaları korunur.
          </DialogDescription>
        </DialogHeader>

        {step === "loading" && (
          <div className="flex justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {step === "preview" && preview && (
          <div className="space-y-3 text-sm">
            <p className="font-medium">Hedef alan: <span className="text-foreground">{preview.parentFieldName}</span></p>
            <ul className="space-y-1 text-muted-foreground list-disc list-inside">
              <li>{preview.directArticleCount} makale &quot;{preview.parentFieldName}&quot; alanına taşınacak</li>
              {preview.directChildCount > 0 && (
                <li>{preview.directChildCount} alt alan üst alana taşınacak</li>
              )}
              <li>Drive klasöründeki dosyalar üst alanın Drive klasörüne taşınacak</li>
              <li>&quot;{fieldName}&quot; Drive klasörü (boşaldıktan sonra) silinecek</li>
            </ul>

            {preview.otherOwners.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800 p-3 space-y-1">
                <p className="font-medium text-amber-800 dark:text-amber-300">Başkalarının makaleleri etkileniyor</p>
                <ul className="text-xs text-amber-700 dark:text-amber-400 list-disc list-inside">
                  {preview.otherOwners.map((o) => (
                    <li key={o.user_id}>{o.name ?? o.email} — {o.count} makale</li>
                  ))}
                </ul>
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  Onay isteği gönderilecek. Hepsi onayladığında işlem otomatik gerçekleşecek.
                </p>
              </div>
            )}

            <Button className="w-full" variant="destructive" onClick={() => setStep("confirm")}>
              Devam et
            </Button>
          </div>
        )}

        {step === "confirm" && preview && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Onaylamak için alan adını tam olarak yazın:
              <span className="font-mono font-medium text-foreground ml-1">{fieldName}</span>
            </p>
            <Input
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              placeholder={fieldName}
              autoFocus
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => setStep("preview")}>Geri</Button>
              <Button
                variant="destructive"
                disabled={submitting || confirmation.trim().toUpperCase() !== fieldName.toUpperCase()}
                onClick={handleExecute}
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {preview.can_execute_directly ? "Taşı ve Sil" : "Onay İste"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

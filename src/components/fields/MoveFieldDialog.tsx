"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { buildFieldPath, flattenFields } from "@/lib/fields"
import { sendJson } from "@/lib/fetch-json"
import type { FieldWithChildren } from "@/types/database"

const TOP_LEVEL = "top"

interface Props {
  field: FieldWithChildren
  fields: FieldWithChildren[]
  onClose: () => void
}

/** Move a field, with everything below it, under another field. */
export function MoveFieldDialog({ field, fields, onClose }: Props) {
  const queryClient = useQueryClient()
  const [target, setTarget] = useState("")
  const [moving, setMoving] = useState(false)

  const excluded = new Set(flattenFields([field]).map((f) => f.id))
  if (field.parent_id) excluded.add(field.parent_id) // already there
  const options = flattenFields(fields).filter((f) => !excluded.has(f.id))

  const handleMove = async () => {
    setMoving(true)
    try {
      await sendJson(`/api/fields/${field.id}/move`, "PATCH", { parent_id: target === TOP_LEVEL ? null : target })
      toast.success(`"${field.name}" taşındı`)
      await Promise.all(["fields", "articles", "activity-log"].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key] })
      ))
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Taşıma başarısız")
    } finally {
      setMoving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Alanı Taşı</DialogTitle>
          <DialogDescription className="truncate">{field.name}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger>
              <SelectValue placeholder="Hedef alan seçin...">
                {target === TOP_LEVEL ? "En üst seviye (ana alan)" : target ? buildFieldPath(target, fields) : "Hedef alan seçin..."}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {field.parent_id && <SelectItem value={TOP_LEVEL}>En üst seviye (ana alan)</SelectItem>}
              {options.map(({ id, label }) => (
                <SelectItem key={id} value={id} className="font-mono text-sm">{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Alt alanlar ve makaleler alanla birlikte taşınır; Drive klasörü de hedefin altına alınır.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>İptal</Button>
          <Button disabled={!target || moving} onClick={handleMove}>
            {moving && <Loader2 className="h-4 w-4 animate-spin" />}
            Taşı
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

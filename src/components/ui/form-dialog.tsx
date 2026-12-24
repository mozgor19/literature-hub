"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"

const NONE = "none"

export interface FormField {
  name: string
  label: string
  type?: "text" | "date" | "url" | "textarea" | "select" | "pdf"
  required?: boolean
  initial?: string | null
  placeholder?: string
  hint?: string
  rows?: number
  options?: Array<{ value: string; label: string }>
}

interface Props {
  title: string
  description?: string
  fields: FormField[]
  submitLabel?: string
  /** Throw to keep the dialog open and show the error. */
  onSubmit: (values: Record<string, string>, file: File | null) => Promise<void>
  onClose: () => void
  /** Shown beside the buttons. */
  extra?: React.ReactNode
}

/** A dialog with a simple form. Mount it only while it is open. */
export function FormDialog({ title, description, fields, submitLabel = "Kaydet", onSubmit, onClose, extra }: Props) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.filter((f) => f.type !== "pdf").map((f) => [f.name, f.initial ?? ""]))
  )
  const [file, setFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      await onSubmit(values, file)
      onClose()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Kayıt başarısız")
    } finally {
      setSaving(false)
    }
  }

  const renderControl = (f: FormField) => {
    const id = `form-${f.name}`
    const value = values[f.name] ?? ""
    const set = (v: string) => setValues((prev) => ({ ...prev, [f.name]: v }))
    if (f.type === "textarea") {
      return <Textarea id={id} rows={f.rows ?? 3} required={f.required} placeholder={f.placeholder} value={value} onChange={(e) => set(e.target.value)} />
    }
    if (f.type === "select") {
      return (
        <Select value={value || NONE} onValueChange={(v) => set(v === NONE ? "" : v)}>
          <SelectTrigger id={id}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{f.placeholder ?? "—"}</SelectItem>
            {f.options?.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      )
    }
    if (f.type === "pdf") {
      return <Input id={id} type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
    }
    return (
      <Input
        id={id} type={f.type ?? "text"} required={f.required} placeholder={f.placeholder}
        value={value} onChange={(e) => set(e.target.value)}
      />
    )
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {fields.map((f) => (
            <div key={f.name} className="space-y-2">
              <Label htmlFor={`form-${f.name}`}>
                {f.label} {f.required && <span className="text-destructive">*</span>}
              </Label>
              {renderControl(f)}
              {f.hint && <p className="text-xs text-muted-foreground">{f.hint}</p>}
            </div>
          ))}
          <DialogFooter>
            {extra}
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>İptal</Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

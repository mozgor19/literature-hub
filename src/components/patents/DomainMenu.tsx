"use client"

import { useState } from "react"
import { useSession } from "next-auth/react"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2, MoreHorizontal, Pencil, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { FormDialog } from "@/components/ui/form-dialog"
import { sendJson } from "@/lib/fetch-json"

interface Props {
  domain: { name: string; slug: string; description: string | null; created_by: string | null }
  companyCount: number
  patentCount: number
  /** Leaves the page; set it where the page is about this domain. */
  onDeleted?: () => void
}

/** Edit and delete actions of a patent domain. */
export function DomainMenu({ domain, companyCount, patentCount, onDeleted }: Props) {
  const queryClient = useQueryClient()
  const { data: session } = useSession()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const url = `/api/patents/domains/${encodeURIComponent(domain.slug)}`
  const canDelete = !!session?.user && (session.user.isAdmin || domain.created_by === session.user.id)
  const refresh = (refetchType: "active" | "none" = "active") => Promise.all(["patents", "project", "activity-log"].map((key) =>
    queryClient.invalidateQueries({ queryKey: [key], refetchType })))

  const remove = async () => {
    const contents = companyCount + patentCount > 0
      ? `\n\n${companyCount} şirket bu alandan çıkarılacak, ${patentCount} patent Drive klasörüyle birlikte kalıcı olarak silinecek. ` +
        "Şirketlerin yol haritası yazıları saklanır."
      : ""
    if (!confirm(`"${domain.name}" patent alanı silinsin mi?${contents}`)) return
    setDeleting(true)
    try {
      await sendJson(url, "DELETE")
      toast.success(`"${domain.name}" silindi`)
      // On the deleted domain's own page, only mark as stale: the next page refetches.
      await refresh(onDeleted ? "none" : "active")
      onDeleted?.()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Silinemedi")
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground"
            aria-label={`${domain.name} işlemleri`} disabled={deleting}
          >
            {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            <Pencil className="h-3.5 w-3.5 mr-2" />
            Adı ve açıklamayı düzenle
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive" disabled={!canDelete} onSelect={remove}
          >
            <Trash2 className="h-3.5 w-3.5 mr-2" />
            {canDelete ? "Alanı sil" : "Alanı sil (ekleyen veya admin)"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {editing && (
        <FormDialog
          title="Patent Alanını Düzenle" onClose={() => setEditing(false)}
          fields={[
            { name: "name", label: "Alan adı", required: true, initial: domain.name },
            { name: "description", label: "Açıklama", type: "textarea", initial: domain.description },
          ]}
          onSubmit={async (values) => {
            await sendJson(url, "PATCH", values)
            toast.success("Kaydedildi")
            await refresh()
          }}
        />
      )}
    </>
  )
}

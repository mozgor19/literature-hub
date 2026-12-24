"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { ExternalLink, FileText, Plus, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"
import { AttachDialog } from "@/components/projects/AttachDialog"
import { sendJson } from "@/lib/fetch-json"

export interface ProjectPatent {
  id: string
  title: string
  patent_number: string | null
  publication_date: string | null
  external_url: string | null
  drive_web_link: string | null
}

/** Patents referenced by a project. */
export function ProjectPatents({ projectId, patents, canEdit }: { projectId: string; patents: ProjectPatent[]; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)

  const detach = async (patent: ProjectPatent) => {
    if (!confirm(`"${patent.title}" patentini bu projeden çıkarmak istiyor musunuz?`)) return
    try {
      await sendJson(`/api/projects/${projectId}/patents?patent_id=${patent.id}`, "DELETE")
      toast.success("Patent projeden çıkarıldı")
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Çıkarılamadı")
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Patentler ({patents.length})</h2>
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus className="h-4 w-4 mr-1" />Patent Ekle</Button>
        )}
      </div>
      {patents.length === 0 ? (
        <p className="rounded-lg border py-6 text-center text-sm text-muted-foreground">Bu projede henüz patent yok</p>
      ) : (
        <ul className="rounded-md border divide-y">
          {patents.map((p) => (
            <li key={p.id} className="flex items-center gap-2 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-snug">{p.title}</p>
                <p className="text-xs text-muted-foreground">{[p.patent_number, p.publication_date?.slice(0, 4)].filter(Boolean).join(" · ")}</p>
              </div>
              {p.external_url && (
                <Tooltip content="Kaynağı aç">
                  <Button asChild variant="ghost" size="icon" className="h-7 w-7">
                    <a href={p.external_url} target="_blank" rel="noopener noreferrer" aria-label="Kaynağı aç"><ExternalLink className="h-3.5 w-3.5" /></a>
                  </Button>
                </Tooltip>
              )}
              {p.drive_web_link && (
                <Tooltip content="PDF'i Drive'da aç">
                  <Button asChild variant="ghost" size="icon" className="h-7 w-7">
                    <a href={p.drive_web_link} target="_blank" rel="noopener noreferrer" aria-label="PDF'i Drive'da aç"><FileText className="h-3.5 w-3.5" /></a>
                  </Button>
                </Tooltip>
              )}
              {canEdit && (
                <Tooltip content="Projeden çıkar">
                  <Button
                    variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    aria-label="Projeden çıkar" onClick={() => detach(p)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </Tooltip>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <AttachDialog kind="patents" owner={{ type: "projects", id: projectId }} attachedIds={new Set(patents.map((p) => p.id))} onClose={() => setAdding(false)} />
      )}
    </section>
  )
}

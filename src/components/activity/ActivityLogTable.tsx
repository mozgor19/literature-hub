"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { Loader2, Undo2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip } from "@/components/ui/tooltip"
import { fetchJson } from "@/lib/fetch-json"

interface LogEntry {
  id: string
  action_type: string
  created_at: string
  undone_at: string | null
  undo_log_id: string | null
  old_value: Record<string, unknown>
  new_value: Record<string, unknown>
  actor: { id: string; name: string | null; email: string } | null
  field: { id: string; name: string } | null
  article: { id: string; title: string } | null
}

function actionLabel(entry: LogEntry): string {
  const old = entry.old_value
  const nw = entry.new_value
  switch (entry.action_type) {
    case "rename":
      return `Alan yeniden adlandırıldı: "${old.name}" → "${nw.name}"`
    case "undo_rename":
      return `Yeniden adlandırma geri alındı: "${old.name}" → "${nw.name}"`
    case "move":
      return `Makale farklı alana taşındı`
    case "undo_move":
      return `Makale taşıması geri alındı`
    case "field_move_up_delete":
      return `Alan silindi (içerik üst alana taşındı): "${(old.field_name as string) ?? "—"}"`
    case "article_add":
      return `Makale eklendi: "${(nw.title as string) ?? "—"}"`
    case "article_delete":
      return `Makale silindi: "${(old.title as string) ?? "—"}"`
    case "project_create":
      return `Proje oluşturuldu: "${(nw.name as string) ?? "—"}"`
    case "project_delete":
      return `Proje silindi: "${(old.name as string) ?? "—"}"`
    case "field_move":
      return `Alan taşındı: "${old.name}" → ${nw.parent_name ? `"${nw.parent_name}" altına` : "en üst seviyeye"}`
    case "patent_add":
      return `Patent eklendi: "${(nw.title as string) ?? "—"}"`
    case "patent_move":
      return `Patent farklı alt alana taşındı: "${(old.title as string) ?? "—"}"`
    case "patent_delete":
      if (old.scope === "domain") return `Patent alanı silindi: "${old.domain}" (${old.patents} patent)`
      if (old.scope === "company") return `Şirket "${old.domain}" patent alanından kaldırıldı: "${old.company}" (${old.patents} patent)`
      return `Patent silindi: "${(old.title as string) ?? "—"}"`
    default:
      return entry.action_type
  }
}

function timeAgo(dateStr: string): string {
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000)
  if (diff < 60) return "az önce"
  if (diff < 3600) return `${Math.floor(diff / 60)}d önce`
  if (diff < 86400) return `${Math.floor(diff / 3600)}s önce`
  return new Date(dateStr).toLocaleDateString("tr-TR")
}

interface Props {
  isAdmin: boolean
  currentUserId: string
}

export function ActivityLogTable({ isAdmin, currentUserId }: Props) {
  const queryClient = useQueryClient()
  const router = useRouter()

  const { data: entries = [], isLoading } = useQuery<LogEntry[]>({
    queryKey: ["activity-log"],
    queryFn: () => fetchJson("/api/activity-log"),
  })

  const handleUndo = async (entry: LogEntry) => {
    const res = await fetch(`/api/activity-log/${entry.id}/undo`, { method: "POST" })
    const data = await res.json() as { error?: string }
    if (!res.ok) { toast.error(data.error ?? "Geri alma başarısız"); return }
    toast.success("İşlem geri alındı")
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["activity-log"] }),
      queryClient.invalidateQueries({ queryKey: ["articles"] }),
      queryClient.invalidateQueries({ queryKey: ["fields"] }),
    ])
    router.refresh()
  }

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
      </div>
    )
  }

  if (entries.length === 0) {
    return (
      <div className="rounded-lg border py-12 text-center text-muted-foreground text-sm">
        Henüz aktivite kaydı yok.
      </div>
    )
  }

  return (
    <div className="rounded-md border divide-y">
      {entries.map((entry) => {
        const isUndoable =
          !entry.undone_at &&
          (entry.action_type === "rename" || entry.action_type === "move") &&
          (isAdmin || entry.actor?.id === currentUserId)

        return (
          <div key={entry.id} className="flex items-start gap-4 px-4 py-3">
            <div className="flex-1 min-w-0 space-y-0.5">
              <p className="text-sm">{actionLabel(entry)}</p>
              {entry.article && (
                <p className="text-xs text-muted-foreground truncate">
                  Makale: {entry.article.title}
                </p>
              )}
              {entry.field && (
                <p className="text-xs text-muted-foreground">
                  Alan: {entry.field.name}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {entry.actor?.name ?? entry.actor?.email ?? "?"} · {timeAgo(entry.created_at)}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {entry.undone_at && (
                <Badge variant="outline" className="text-xs">Geri alındı</Badge>
              )}
              {entry.undo_log_id && !entry.undone_at && (
                <Badge variant="secondary" className="text-xs">Geri alma</Badge>
              )}
              {isUndoable && (
                <Tooltip content="Bu işlemi geri al">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    onClick={() => handleUndo(entry)}
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                  </Button>
                </Tooltip>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

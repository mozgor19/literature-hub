"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Loader2, Clock, Check, X } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { fetchJson } from "@/lib/fetch-json"

interface ApprovalRow {
  id: string
  status: string
  approver: { id: string; name: string | null; email: string }
}

interface PendingAction {
  id: string
  action_type: "move_up_delete" | "rename"
  new_name: string | null
  status: string
  created_at: string
  field: { id: string; name: string } | null
  approvals?: ApprovalRow[]
  initiator?: { id: string; name: string | null; email: string }
}

interface PendingData {
  initiated: PendingAction[]
  to_approve: (PendingAction & { approval_row_id: string })[]
}

function actionLabel(type: string, newName: string | null): string {
  if (type === "rename") return `"${newName}" olarak yeniden adlandırma`
  return "Taşı ve Sil"
}

export function PendingFieldActionsPanel() {
  const queryClient = useQueryClient()
  const { data, isLoading } = useQuery<PendingData>({
    queryKey: ["pending-field-actions"],
    queryFn: () => fetchJson("/api/pending-field-actions"),
    refetchInterval: 30_000,
  })

  const respond = async (actionId: string, verdict: "approve" | "reject") => {
    const res = await fetch(`/api/pending-field-actions/${actionId}/${verdict}`, { method: "POST" })
    const d = await res.json() as { status?: string; error?: string }
    if (!res.ok) { toast.error(d.error ?? "İşlem başarısız"); return }
    if (d.status === "completed") toast.success("Tüm onaylar tamamlandı, işlem gerçekleşti.")
    else if (d.status === "waiting_for_others") toast.success("Onayınız kaydedildi, diğerleri bekleniyor.")
    else toast.success("Reddettiniz.")
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["pending-field-actions"] }),
      queryClient.invalidateQueries({ queryKey: ["fields"] }),
      queryClient.invalidateQueries({ queryKey: ["articles"] }),
      queryClient.invalidateQueries({ queryKey: ["activity-log"] }),
    ])
  }

  const total = (data?.initiated?.length ?? 0) + (data?.to_approve?.length ?? 0)
  if (!isLoading && total === 0) return null

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
        Bekleyen Alan İşlemleri
      </h2>

      {isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}

      {/* Actions waiting for others' approval (I initiated) */}
      {(data?.initiated ?? []).map((action) => (
        <Card key={action.id} className="border-amber-200 dark:border-amber-800">
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-sm flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-500" />
              &quot;{action.field?.name}&quot; — {actionLabel(action.action_type, action.new_name)}
              <Badge variant="outline" className="ml-auto text-xs">Onay Bekleniyor</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4 space-y-1">
            {(action.approvals ?? []).map((a) => (
              <div key={a.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                {a.status === "approved" && <Check className="h-3 w-3 text-green-500" />}
                {a.status === "rejected" && <X className="h-3 w-3 text-destructive" />}
                {a.status === "pending" && <Clock className="h-3 w-3 text-amber-500" />}
                <span>{a.approver.name ?? a.approver.email}</span>
                <span className="ml-auto">
                  {a.status === "approved" ? "Onayladı" : a.status === "rejected" ? "Reddetti" : "Bekliyor"}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}

      {/* Actions I need to approve */}
      {(data?.to_approve ?? []).map((action) => (
        <Card key={action.id} className="border-blue-200 dark:border-blue-800">
          <CardHeader className="pb-2 pt-4 px-4">
            <CardTitle className="text-sm">
              {action.initiator?.name ?? action.initiator?.email ?? "Biri"} sizden onay istiyor
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4 space-y-3">
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">&quot;{action.field?.name}&quot;</span> alanı için{" "}
              <span className="font-medium text-foreground">
                {actionLabel(action.action_type, action.new_name)}
              </span>{" "}
              işlemi. Bu işlem sizin makalelerinizi de etkiliyor.
            </p>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => respond(action.id, "approve")} className="gap-1">
                <Check className="h-3.5 w-3.5" /> Onayla
              </Button>
              <Button size="sm" variant="destructive" onClick={() => respond(action.id, "reject")} className="gap-1">
                <X className="h-3.5 w-3.5" /> Reddet
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

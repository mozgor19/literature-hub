"use client"

import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2, Circle, ExternalLink, Loader2, XCircle } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { PageShell } from "@/components/ui/page-shell"
import type { SetupCheck, SetupState } from "@/app/api/admin/setup/route"
import { fetchJson, sendJson } from "@/lib/fetch-json"

const STATE = {
  ok: { icon: CheckCircle2, className: "text-green-600", label: "Tamam" },
  missing: { icon: XCircle, className: "text-destructive", label: "Eksik" },
  optional: { icon: Circle, className: "text-muted-foreground", label: "İsteğe bağlı" },
} satisfies Record<SetupCheck["state"], unknown>

export default function SetupPage() {
  const queryClient = useQueryClient()
  const { data, isLoading, error } = useQuery<SetupState, Error>({
    queryKey: ["admin-setup"], queryFn: () => fetchJson("/api/admin/setup"), retry: false,
  })
  const [connecting, setConnecting] = useState(false)

  const connect = async () => {
    setConnecting(true)
    try {
      await sendJson("/api/admin/setup", "POST")
      await queryClient.invalidateQueries({ queryKey: ["admin-setup"] })
      toast.success("Ortak Drive bağlandı")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bağlanamadı", { duration: 10_000 })
    } finally {
      setConnecting(false)
    }
  }

  return (
    <PageShell
      title="Kurulum durumu"
      subtitle="Uygulamanın çalışması için gerekenler. Bu sayfayı yalnızca yöneticiler görür."
      isLoading={isLoading}
      error={error}
    >
      <ul className="divide-y rounded-lg border">
        {data?.checks.map((check) => {
          const { icon: Icon, className, label } = STATE[check.state]
          return (
            <li key={check.id} className="flex gap-3 p-4">
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${className}`} aria-label={label} />
              <div className="min-w-0 space-y-2">
                <div>
                  <p className="text-sm font-medium">{check.title}</p>
                  <p className="break-words text-sm text-muted-foreground">{check.detail}</p>
                </div>
                {check.id === "drive" && data.drive.can_connect && (
                  <Button size="sm" onClick={connect} disabled={connecting}>
                    {connecting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Benim Drive&apos;ımı ortak kütüphane yap
                  </Button>
                )}
                {check.id === "drive" && data.drive.connected && data.drive.folder_id && (
                  <>
                    <p className="text-sm text-muted-foreground">
                      Üyelerin PDF&apos;leri Drive&apos;da da açabilmesi için bu klasörü onlarla paylaşın.
                    </p>
                    <Button asChild size="sm" variant="outline">
                      <a href={`https://drive.google.com/drive/folders/${data.drive.folder_id}`} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" />Klasörü aç
                      </a>
                    </Button>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </PageShell>
  )
}

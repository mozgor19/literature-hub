"use client"

import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ExternalLink, HardDrive, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { SectionCard } from "@/components/ui/section-card"
import { fetchJson, sendJson } from "@/lib/fetch-json"

interface DriveState { connected: boolean; folder_id: string | null; files: number }

/** Lets the user keep their private PDFs in their own Google Drive. */
export function DriveCard() {
  const queryClient = useQueryClient()
  const { data } = useQuery<DriveState, Error>({ queryKey: ["drive"], queryFn: () => fetchJson("/api/drive"), retry: false })
  const [progress, setProgress] = useState<string | null>(null)
  if (!data) return null // before migration 019

  const run = async (label: string, work: () => Promise<void>, done: string) => {
    setProgress(label)
    try {
      await work()
      toast.success(done)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "İşlem başarısız", { duration: 10_000 })
    } finally {
      await Promise.all([["drive"], ["space"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
      setProgress(null)
    }
  }

  const connect = () => run("Bağlanıyor…", async () => { await sendJson("/api/drive", "POST") }, "Google Drive'ınız bağlandı")

  const disconnect = () => {
    if (!confirm("Drive'ınızdaki gizli PDF'ler uygulamanın kapalı klasörüne taşınır ve bağlantı kesilir. Devam edilsin mi?")) return
    void run("Bağlantı kesiliyor…", async () => {
      let remaining: number
      do {
        remaining = (await sendJson<{ remaining: number }>("/api/drive", "DELETE")).remaining
        if (remaining > 0) setProgress(`Dosyalar taşınıyor, ${remaining} kaldı…`)
      } while (remaining > 0)
    }, "Bağlantı kesildi")
  }

  return (
    <SectionCard icon={HardDrive} title="Google Drive'ım">
      {data.connected ? (
        <>
          <p className="text-sm">
            Bağlı. Yeni eklediğiniz gizli makalelerin PDF&apos;leri kendi Drive&apos;ınızdaki{" "}
            <span className="font-medium">Literature Hub</span> klasöründe durur
            {data.files > 0 && ` (şu an ${data.files} dosya)`}.
          </p>
          <div className="flex flex-wrap gap-2">
            {data.folder_id && (
              <Button asChild size="sm" variant="outline">
                <a href={`https://drive.google.com/drive/folders/${data.folder_id}`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" />Klasörü aç
                </a>
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={disconnect} disabled={progress !== null}>
              {progress && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {progress ?? "Bağlantıyı kes"}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Gizli makalelerinizin PDF&apos;leri uygulamanın klasörü yerine kendi Google Drive&apos;ınızda dursun. Uygulama
            yalnızca kendi oluşturduğu dosyaları görür. Seçtiğiniz kişiler PDF&apos;i uygulama içinden açmaya devam eder.
          </p>
          <Button size="sm" onClick={connect} disabled={progress !== null}>
            {progress && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {progress ?? "Drive'ımı bağla"}
          </Button>
        </>
      )}
    </SectionCard>
  )
}

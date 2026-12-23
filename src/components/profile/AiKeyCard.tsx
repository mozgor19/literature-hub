"use client"

import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { KeyRound, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { fetchJson, sendJson } from "@/lib/fetch-json"

/** Add, replace or remove the user's own Claude API key. */
export function AiKeyCard() {
  const queryClient = useQueryClient()
  const [value, setValue] = useState("")
  const [busy, setBusy] = useState(false)
  const { data, error } = useQuery<{ key: { key_hint: string } | null }, Error>({
    queryKey: ["ai-key"],
    queryFn: () => fetchJson("/api/ai/key"),
  })

  const run = async (action: () => Promise<unknown>, message: string) => {
    setBusy(true)
    try {
      await action()
      setValue("")
      toast.success(message)
      await queryClient.invalidateQueries({ queryKey: ["ai-key"] })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "İşlem başarısız")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-xl border bg-card p-4 space-y-3">
      <h2 className="flex items-center gap-2 font-semibold">
        <KeyRound className="h-4 w-4 text-muted-foreground" />
        Claude API Anahtarı
      </h2>
      <p className="text-sm text-muted-foreground">
        Makale ve proje sohbetleri kendi anahtarınızla çalışır; ücret Anthropic hesabınıza yansır.
        Anahtar şifrelenerek saklanır ve tekrar gösterilmez.
      </p>
      {error ? <p className="text-sm text-muted-foreground">{error.message}</p> : (
        <>
          {data?.key && (
            <div className="flex items-center justify-between gap-2 text-sm">
              <span>Kayıtlı anahtar: <span className="font-mono">{data.key.key_hint}</span></span>
              <Button
                variant="ghost" size="sm" disabled={busy}
                onClick={() => run(() => sendJson("/api/ai/key", "DELETE"), "Anahtar kaldırıldı")}
              >
                Kaldır
              </Button>
            </div>
          )}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void run(() => sendJson("/api/ai/key", "PUT", { api_key: value }), "Anahtar doğrulandı ve kaydedildi")
            }}
          >
            <Input
              type="password" autoComplete="off" aria-label="Claude API anahtarı"
              placeholder="sk-ant-…" value={value} onChange={(e) => setValue(e.target.value)}
            />
            <Button type="submit" disabled={busy || !value.trim()}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {data?.key ? "Değiştir" : "Kaydet"}
            </Button>
          </form>
        </>
      )}
    </div>
  )
}

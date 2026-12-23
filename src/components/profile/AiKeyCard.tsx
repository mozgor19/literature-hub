"use client"

import { useState } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, KeyRound, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { ProviderSteps } from "@/components/profile/ProviderSteps"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PROVIDER_IDS, PROVIDERS, type AiKeyStatus, type ProviderId } from "@/lib/ai-providers"
import { fetchJson, sendJson } from "@/lib/fetch-json"

/** Choose an AI provider; add, replace or remove the user's own key for it. */
export function AiKeyCard() {
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<ProviderId | null>(null)
  const [value, setValue] = useState("")
  const [busy, setBusy] = useState(false)
  const { data, error } = useQuery<AiKeyStatus, Error>({
    queryKey: ["ai-key"],
    queryFn: () => fetchJson("/api/ai/key"),
  })
  const provider = selected ?? data?.active ?? "gemini"
  const { label, price, keyPlaceholder } = PROVIDERS[provider]
  const saved = data?.keys[provider]
  const active = data?.active === provider

  const { data: models = [], isLoading: modelsLoading } = useQuery<string[], Error>({
    queryKey: ["ai-models", provider, saved?.hint],
    queryFn: () => fetchJson(`/api/ai/models?provider=${provider}`),
    enabled: !!saved,
    staleTime: 10 * 60_000,
    retry: false,
  })

  const run = async (action: () => Promise<AiKeyStatus>, message: string) => {
    setBusy(true)
    try {
      queryClient.setQueryData(["ai-key"], await action())
      setValue("")
      toast.success(message)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "İşlem başarısız")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-xl border bg-card p-4 space-y-4">
      <div className="space-y-1">
        <h2 className="flex items-center gap-2 font-semibold">
          <KeyRound className="h-4 w-4 text-muted-foreground" />
          Yapay Zekâ Anahtarı
        </h2>
        <p className="text-sm text-muted-foreground">
          Sohbet, etiket önerisi ve taslaklar kendi anahtarınızla çalışır. Anahtar şifrelenerek saklanır ve tekrar gösterilmez.{" "}
          <Link href="/profile/ai-keys" className="text-primary hover:underline">Hangisini seçmeliyim, nasıl alırım?</Link>{" · "}
          <Link href="/profile/ai-history" className="text-primary hover:underline">Geçmiş sorularım</Link>
        </p>
      </div>
      {error ? <p className="text-sm text-muted-foreground">{error.message}</p> : (
        <>
          <div role="group" aria-label="Yapay zekâ sağlayıcısı" className="flex flex-wrap gap-1.5">
            {PROVIDER_IDS.map((id) => (
              <Button
                key={id} type="button" size="sm" variant={id === provider ? "default" : "outline"} className="h-8"
                aria-pressed={id === provider} onClick={() => { setSelected(id); setValue("") }}
              >
                {data?.active === id && <Check className="h-3.5 w-3.5" aria-label="Kullanılıyor" />}
                {PROVIDERS[id].label}
              </Button>
            ))}
          </div>

          {saved && (
            <div className="space-y-3 rounded-lg bg-muted/50 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {active ? `${label} kullanılıyor` : `${label} anahtarı kayıtlı`}{" "}
                  <span className="font-mono text-muted-foreground">{saved.hint}</span>
                </span>
                <div className="flex gap-1">
                  {!active && (
                    <Button
                      size="sm" disabled={busy}
                      onClick={() => run(() => sendJson("/api/ai/key", "PATCH", { provider }), `Artık ${label} kullanılıyor`)}
                    >
                      Bunu kullan
                    </Button>
                  )}
                  <Button
                    variant="ghost" size="sm" disabled={busy}
                    onClick={() => run(() => sendJson(`/api/ai/key?provider=${provider}`, "DELETE"), "Anahtar kaldırıldı")}
                  >
                    Kaldır
                  </Button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Label htmlFor="ai-model" className="shrink-0">Model</Label>
                <Select
                  value={saved.model} disabled={busy}
                  onValueChange={(model) => run(() => sendJson("/api/ai/key", "PATCH", { provider, model }), `Model seçildi: ${model}`)}
                >
                  <SelectTrigger id="ai-model" className="h-8 min-w-0 bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent className="max-h-72">
                    {[...new Set([PROVIDERS[provider].defaultModel, saved.model, ...models])].map((model) => (
                      <SelectItem key={model} value={model}>
                        {model}{model === PROVIDERS[provider].defaultModel && " (önerilen)"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {modelsLoading && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" />}
              </div>
            </div>
          )}

          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void run(() => sendJson("/api/ai/key", "PUT", { provider, api_key: value }), `${label} anahtarı doğrulandı ve kaydedildi`)
            }}
          >
            <Input
              type="password" autoComplete="off" aria-label={`${label} API anahtarı`}
              placeholder={saved ? "Yeni anahtarla değiştir" : keyPlaceholder} value={value} onChange={(e) => setValue(e.target.value)}
            />
            <Button type="submit" disabled={busy || !value.trim()}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {saved ? "Değiştir" : "Kaydet"}
            </Button>
          </form>

          {!saved && (
            <div className="space-y-2 border-t pt-3">
              <p className="text-sm font-medium">{label} anahtarı nasıl alınır? <span className="font-normal text-muted-foreground">· {price}</span></p>
              <ProviderSteps provider={provider} />
            </div>
          )}
        </>
      )}
    </div>
  )
}

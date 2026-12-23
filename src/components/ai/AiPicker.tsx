"use client"

import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PROVIDER_IDS, PROVIDERS, type AiKeyStatus, type ProviderId } from "@/lib/ai-providers"
import { fetchJson, sendJson } from "@/lib/fetch-json"

export const AI_PICK = ["ai-pick"]

/**
 * Which of the user's AI providers to use. The choice is stored with the keys,
 * so it applies everywhere. `quiet`: show nothing when there is no choice.
 */
export function AiPicker({ quiet = false }: { quiet?: boolean }) {
  const queryClient = useQueryClient()
  const { data } = useQuery<AiKeyStatus, Error>({ queryKey: ["ai-key"], queryFn: () => fetchJson("/api/ai/key") })
  const pick = useMutation({
    mutationKey: AI_PICK,
    mutationFn: (provider: ProviderId) => sendJson<AiKeyStatus>("/api/ai/key", "PATCH", { provider }),
    onSuccess: (status) => queryClient.setQueryData(["ai-key"], status),
    onError: (err) => toast.error(err.message),
  })

  const options = PROVIDER_IDS.filter((id) => data?.keys[id])
  if (!data || (quiet && options.length < 2)) return null
  if (options.length === 0 || !data.active) {
    return <Link href="/profile" className="text-xs text-primary hover:underline">Yapay zekâ anahtarı ekleyin</Link>
  }
  return (
    <Select
      value={pick.isPending ? pick.variables : data.active} disabled={pick.isPending || options.length < 2}
      onValueChange={(id) => pick.mutate(id as ProviderId)}
    >
      <SelectTrigger
        aria-label="Kullanılacak yapay zekâ" title={data.keys[data.active]?.model}
        className="h-8 w-auto gap-1.5 text-xs disabled:opacity-100"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((id) => <SelectItem key={id} value={id}>{PROVIDERS[id].label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

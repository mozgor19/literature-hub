"use client"

import { useState } from "react"
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { BellRing, X } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { DebouncedInput } from "@/components/ui/debounced-input"
import { fetchJson, sendJson } from "@/lib/fetch-json"
import { buildFieldPath, flattenFields } from "@/lib/fields"
import type { FieldWithChildren } from "@/types/database"

type TargetType = "field" | "tag" | "author"
interface Target { type: TargetType; target_id: string; name: string }

const TYPE_LABEL: Record<TargetType, string> = { field: "Alan", tag: "Etiket", author: "Yazar" }

/** Choose the fields, tags and authors to be notified about. */
export function SubscriptionsCard() {
  const queryClient = useQueryClient()
  const [q, setQ] = useState("")
  const [resetKey, setResetKey] = useState(0)

  const { data: subscriptions = [], error } = useQuery<Array<Target & { id: string }>, Error>({
    queryKey: ["subscriptions"],
    queryFn: () => fetchJson("/api/subscriptions"),
  })
  const { data: fields = [] } = useQuery<FieldWithChildren[]>({
    queryKey: ["fields"],
    queryFn: () => fetchJson("/api/fields"),
    enabled: q.length > 0,
  })
  const { data: named = [] } = useQuery<Target[]>({
    queryKey: ["subscription-search", q],
    queryFn: async () => {
      const [tags, authors] = await Promise.all((["tags", "authors"] as const).map((kind) =>
        fetchJson<Array<{ id: string; name: string }>>(`/api/${kind}?q=${encodeURIComponent(q)}`)
      ))
      const toTarget = (type: TargetType) => (x: { id: string; name: string }) => ({ type, target_id: x.id, name: x.name })
      return [...tags.slice(0, 6).map(toTarget("tag")), ...authors.slice(0, 6).map(toTarget("author"))]
    },
    enabled: q.length > 0,
    // The list must not vanish between pressing and releasing the mouse on a result.
    placeholderData: keepPreviousData,
  })

  const needle = q.toLocaleLowerCase("tr")
  const subscribed = new Set(subscriptions.map((s) => s.target_id))
  const results: Target[] = q ? [
    ...flattenFields(fields)
      .map(({ id }) => ({ type: "field" as const, target_id: id, name: buildFieldPath(id, fields) }))
      .filter((f) => f.name.toLocaleLowerCase("tr").includes(needle))
      .slice(0, 6),
    ...named,
  ].filter((r) => !subscribed.has(r.target_id)) : []

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action()
      await queryClient.invalidateQueries({ queryKey: ["subscriptions"] })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "İşlem başarısız")
    }
  }

  return (
    <div className="rounded-xl border bg-card p-4 space-y-3">
      <h2 className="flex items-center gap-2 font-semibold">
        <BellRing className="h-4 w-4 text-muted-foreground" />
        Bildirim Abonelikleri
      </h2>
      <p className="text-sm text-muted-foreground">
        {subscriptions.length === 0
          ? "Aboneliğiniz yok: eklenen her makale için bildirim alırsınız. Abone olduğunuzda yalnızca seçtikleriniz bildirilir."
          : "Yalnızca abone olduğunuz alan (alt alanları dahil), etiket ve yazarların yeni makaleleri bildirilir."}
      </p>
      {error ? <p className="text-sm text-muted-foreground">{error.message}</p> : (
        <>
          {subscriptions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {subscriptions.map((s) => (
                <Badge key={s.id} variant="secondary" className="gap-1 pr-1 text-xs">
                  {TYPE_LABEL[s.type]}: {s.name}
                  <button
                    type="button" aria-label={`${s.name} aboneliğini kaldır`} className="rounded-full hover:opacity-70"
                    onClick={() => run(() => sendJson(`/api/subscriptions?id=${s.id}`, "DELETE"))}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </Badge>
              ))}
            </div>
          )}
          <DebouncedInput
            key={resetKey} value={q} onCommit={(v) => setQ(v.trim())}
            aria-label="Abonelik ara" placeholder="Alan, etiket veya yazar ara…"
          />
          {results.length > 0 && (
            <ul className="max-h-56 overflow-y-auto rounded-md border divide-y">
              {results.map((r) => (
                <li key={`${r.type}-${r.target_id}`}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-accent"
                    onClick={() => run(async () => {
                      await sendJson("/api/subscriptions", "POST", { type: r.type, target_id: r.target_id })
                      setQ("")
                      setResetKey((k) => k + 1)
                    })}
                  >
                    <span className="truncate">{r.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{TYPE_LABEL[r.type]}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}

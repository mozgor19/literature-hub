"use client"

import { useState } from "react"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"

const SEARCH_FROM = 8

interface Props {
  items: Array<{ id: string; name: string; note?: string }>
  selected: string[]
  onChange: (ids: string[]) => void
  /** Names the list for screen readers, e.g. "Kişiler". */
  label: string
  /** Shown instead of an empty list. */
  empty: string
}

/** A list to tick names in, with a search field once it gets long. */
export function CheckList({ items, selected, onChange, label, empty }: Props) {
  const [q, setQ] = useState("")
  const wanted = q.trim().toLocaleLowerCase("tr")
  const shown = items.filter((item) => item.name.toLocaleLowerCase("tr").includes(wanted))

  return (
    <div className="space-y-2">
      {items.length > SEARCH_FROM && (
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="İsim ara…" aria-label={`${label} içinde ara`} className="h-8" />
      )}
      <ul className="max-h-48 overflow-y-auto rounded-md border divide-y" aria-label={label}>
        {shown.map((item) => (
          <li key={item.id}>
            <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-accent">
              <Checkbox
                checked={selected.includes(item.id)}
                onCheckedChange={(checked) => onChange(
                  checked === true ? [...selected, item.id] : selected.filter((id) => id !== item.id)
                )}
              />
              <span className="min-w-0 flex-1 truncate">{item.name}</span>
              {item.note && <span className="shrink-0 text-xs text-muted-foreground">{item.note}</span>}
            </label>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="px-3 py-4 text-center text-sm text-muted-foreground">{items.length === 0 ? empty : "Sonuç yok"}</li>
        )}
      </ul>
    </div>
  )
}

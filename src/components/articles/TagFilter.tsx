"use client"

import { useState } from "react"
import { Check, Search, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { searchTags } from "@/lib/tag-search"
import { useTags } from "./useTags"

const MAX_ROWS = 100

interface Props {
  selectedIds: string[]
  onToggle: (tagId: string) => void
}

/** Searchable tag list, most used first; selected tags stay visible on top. */
export function TagFilter({ selectedIds, onToggle }: Props) {
  const { data: allTags = [], isLoading } = useTags()
  // An unused tag would only lead to an empty list.
  const tags = allTags.filter((tag) => tag.article_count > 0 || selectedIds.includes(tag.id))
  const [search, setSearch] = useState("")
  const selected = tags.filter((tag) => selectedIds.includes(tag.id))
  const matches = searchTags(tags, search)

  const toggle = (id: string) => {
    onToggle(id)
    setSearch("")
  }

  return (
    <div className="space-y-2">
      <Label htmlFor="tag-search">Etiketler</Label>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selected.map((tag) => (
            <Badge key={tag.id} className="max-w-full gap-1 pr-1 text-xs">
              <span className="truncate">{tag.name}</span>
              <button
                type="button"
                aria-label={`${tag.name} etiketini kaldır`}
                className="rounded-full hover:opacity-70"
                onClick={() => onToggle(tag.id)}
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          id="tag-search"
          value={search}
          placeholder={tags.length > 0 ? `${tags.length} etikette ara…` : "Etiket ara…"}
          className="pl-8 text-sm"
          autoComplete="off"
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setSearch("")
            if (e.key === "Enter" && search.trim() && matches.length > 0) {
              e.preventDefault()
              toggle(matches[0].id)
            }
          }}
        />
      </div>
      <ul className="max-h-56 overflow-y-auto rounded-md border border-input bg-background p-1">
        {matches.slice(0, MAX_ROWS).map((tag) => {
          const isSelected = selectedIds.includes(tag.id)
          return (
            <li key={tag.id}>
              <button
                type="button"
                aria-pressed={isSelected}
                title={tag.name}
                className={cn(
                  "flex w-full items-center gap-2 rounded-sm px-2 py-1 text-left text-sm hover:bg-accent",
                  isSelected && "bg-accent font-medium text-primary"
                )}
                onClick={() => toggle(tag.id)}
              >
                <Check className={cn("h-3.5 w-3.5 shrink-0", !isSelected && "invisible")} />
                <span className="flex-1 truncate">{tag.name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{tag.article_count}</span>
              </button>
            </li>
          )
        })}
        {matches.length > MAX_ROWS && (
          <li className="px-2 py-1 text-xs text-muted-foreground">Daha fazlası için arama yapın</li>
        )}
        {matches.length === 0 && (
          <li className="px-2 py-1 text-xs text-muted-foreground">
            {isLoading ? "Yükleniyor…" : search.trim() ? "Eşleşen etiket yok" : "Henüz etiket yok"}
          </li>
        )}
      </ul>
      {selected.length > 1 && (
        <p className="text-xs text-muted-foreground">Seçilen etiketlerin hepsini taşıyan makaleler</p>
      )}
    </div>
  )
}

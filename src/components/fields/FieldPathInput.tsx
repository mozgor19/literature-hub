"use client"

import { useRef, useState } from "react"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import type { FieldWithChildren } from "@/types/database"

// ── helpers ──────────────────────────────────────────────────────────────────

function findNodeById(nodes: FieldWithChildren[], id: string): FieldWithChildren | undefined {
  for (const n of nodes) {
    if (n.id === id) return n
    const found = findNodeById(n.children, id)
    if (found) return found
  }
  return undefined
}

function longestCommonPrefix(strs: string[]): string {
  if (!strs.length) return ""
  let prefix = strs[0]
  for (const s of strs.slice(1)) {
    while (!s.toLowerCase().startsWith(prefix.toLowerCase()))
      prefix = prefix.slice(0, -1)
  }
  return prefix
}

/**
 * Resolve the list of siblings that are relevant for the CURRENT segment,
 * taking into account both the pre-set parentId and any "/" already typed.
 */
function resolveContext(
  value: string,
  fields: FieldWithChildren[],
  parentId: string | null | undefined
): { currentSiblings: FieldWithChildren[]; currentSegment: string; resolvedPrefix: string } {
  const rootContext: FieldWithChildren[] = parentId
    ? (findNodeById(fields, parentId)?.children ?? [])
    : fields

  const parts = value.split("/")
  const currentSegment = parts[parts.length - 1]
  const resolvedParts = parts.slice(0, -1)

  let context = rootContext
  for (const part of resolvedParts) {
    const node = context.find((c) => c.name.toLowerCase() === part.toLowerCase())
    context = node ? node.children : []
    if (!node) break
  }

  return { currentSiblings: context, currentSegment, resolvedPrefix: resolvedParts.join("/") }
}

// ── component ─────────────────────────────────────────────────────────────────

interface Props {
  value: string
  onChange: (value: string) => void
  fields: FieldWithChildren[]
  parentId?: string | null
  placeholder?: string
  onSubmit?: () => void
}

export function FieldPathInput({ value, onChange, fields, parentId, placeholder, onSubmit }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [cycleIndex, setCycleIndex] = useState(-1)

  const { currentSiblings, currentSegment, resolvedPrefix } = resolveContext(value, fields, parentId)

  const filteredSiblings = currentSegment.length > 0
    ? currentSiblings.filter((s) => s.name.toLowerCase().startsWith(currentSegment.toLowerCase()))
    : currentSiblings

  const hasExactMatch = currentSiblings.some(
    (s) => s.name.toLowerCase() === currentSegment.toLowerCase()
  )

  const buildValue = (segment: string, addSlash = false) => {
    const base = resolvedPrefix ? resolvedPrefix + "/" + segment : segment
    return addSlash ? base + "/" : base
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Tab") {
      e.preventDefault()
      if (filteredSiblings.length === 0) return // new field, nothing to complete

      if (filteredSiblings.length === 1) {
        // Single match → complete + "/" (shell-cd style)
        onChange(buildValue(filteredSiblings[0].name, true))
        setCycleIndex(-1)
        return
      }

      // Multiple matches
      const lcp = longestCommonPrefix(filteredSiblings.map((s) => s.name))
      if (lcp.length > currentSegment.length) {
        // Can extend to LCP
        onChange(buildValue(lcp))
        setCycleIndex(-1)
      } else {
        // Cycle through matches
        const nextIdx = (cycleIndex + 1) % filteredSiblings.length
        setCycleIndex(nextIdx)
        onChange(buildValue(filteredSiblings[nextIdx].name))
      }
      return
    }

    setCycleIndex(-1)
    if (e.key === "Enter") { e.preventDefault(); onSubmit?.() }
    if (e.key === "Escape") setShowSuggestions(false)
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onChange(e.target.value)
    setCycleIndex(-1)
    setShowSuggestions(true)
  }

  const selectSuggestion = (name: string) => {
    onChange(buildValue(name, true))
    setCycleIndex(-1)
    setShowSuggestions(false)
    setTimeout(() => inputRef.current?.focus(), 0)
  }

  const showDropdown =
    showSuggestions &&
    (filteredSiblings.length > 0 || (!hasExactMatch && currentSegment.length > 0))

  return (
    <div className="relative">
      <Input
        ref={inputRef}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onFocus={() => setShowSuggestions(true)}
        onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
        placeholder={placeholder}
        autoFocus
      />

      {showDropdown && (
        <div className="absolute left-0 top-full z-50 mt-1 w-full rounded-md border bg-popover shadow-md">
          <ul className="py-1 max-h-48 overflow-y-auto text-sm">
            {filteredSiblings.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between px-3 py-1.5 cursor-pointer hover:bg-accent"
                onMouseDown={() => selectSuggestion(s.name)}
              >
                <span>{s.name}</span>
                <Badge variant="outline" className="text-xs ml-2 shrink-0">mevcut</Badge>
              </li>
            ))}
            {!hasExactMatch && currentSegment.length > 0 && (
              <li className="flex items-center justify-between px-3 py-1.5 text-muted-foreground">
                <span className="italic">&ldquo;{currentSegment}&rdquo;</span>
                <Badge variant="secondary" className="text-xs ml-2 shrink-0">yeni oluşturulacak</Badge>
              </li>
            )}
          </ul>
          <p className="px-3 py-1.5 text-xs text-muted-foreground border-t">
            Tab ile tamamla · / ile alt alan gir
          </p>
        </div>
      )}
    </div>
  )
}

"use client"

import { useState } from "react"
import { ChevronDown, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"
import { fieldAncestry } from "@/lib/fields"
import type { FieldWithChildren } from "@/types/database"

interface Props {
  fields: FieldWithChildren[]
  /** Selected field ID; "" means all fields. */
  value: string
  onChange: (fieldId: string) => void
  /** Called when the pointer or the focus reaches a field, before any click. */
  onHover?: (fieldId: string) => void
}

/** Collapsible field tree: the arrow opens a branch, the name filters by it. */
export function FieldTreeFilter({ fields, value, onChange, onHover }: Props) {
  // Explicit open/closed choices; the path to the selected field is open by default.
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const selectedPath = new Set(value ? fieldAncestry(value, fields) : [])

  const renderNode = (field: FieldWithChildren, depth: number): React.ReactNode => {
    const hasChildren = field.children.length > 0
    const isOpen = toggled[field.id] ?? selectedPath.has(field.id)
    const selected = field.id === value
    return (
      <li key={field.id}>
        <div
          className={cn("flex items-center rounded-sm hover:bg-accent", selected && "bg-accent")}
          style={{ paddingLeft: `${depth * 12}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              aria-expanded={isOpen}
              aria-label={`${field.name} alt alanları`}
              className="p-1 text-muted-foreground hover:text-foreground shrink-0"
              onClick={() => setToggled((prev) => ({ ...prev, [field.id]: !isOpen }))}
            >
              {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          ) : (
            <span className="w-[22px] shrink-0" />
          )}
          <button
            type="button"
            aria-pressed={selected}
            title={field.name}
            className={cn("flex-1 truncate py-1 pr-2 text-left text-sm", selected && "font-medium text-primary")}
            onPointerEnter={() => onHover?.(field.id)}
            onFocus={() => onHover?.(field.id)}
            onClick={() => {
              setToggled((prev) => ({ ...prev, [field.id]: true }))
              onChange(field.id)
            }}
          >
            {field.name}
          </button>
        </div>
        {hasChildren && isOpen && <ul>{field.children.map((child) => renderNode(child, depth + 1))}</ul>}
      </li>
    )
  }

  return (
    <div className="max-h-72 overflow-y-auto rounded-md border border-input bg-background p-1">
      <button
        type="button"
        aria-pressed={!value}
        className={cn(
          "w-full rounded-sm px-2 py-1 text-left text-sm hover:bg-accent",
          !value && "bg-accent font-medium text-primary"
        )}
        onClick={() => onChange("")}
      >
        Tüm Alanlar
      </button>
      <ul>{fields.map((field) => renderNode(field, 0))}</ul>
    </div>
  )
}

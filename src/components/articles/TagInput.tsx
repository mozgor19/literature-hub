"use client"

import { useId, useRef, useState } from "react"
import { X, Plus } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { searchTags } from "@/lib/tag-search"
import { useTags } from "./useTags"

interface SelectedTag {
  id: string | null  // null = new tag not yet in DB
  name: string
}

interface TagInputProps {
  value: SelectedTag[]
  onChange: (tags: SelectedTag[]) => void
}

const MAX_SUGGESTIONS = 8

/** Pick existing tags or create new ones; the most used are offered before typing. */
export function TagInput({ value, onChange }: TagInputProps) {
  const [inputValue, setInputValue] = useState("")
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState<number | null>(null) // null: the default choice
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const { data: allTags = [] } = useTags()

  const typed = inputValue.trim()
  const selectedNames = new Set(value.map((t) => t.name.toLowerCase()))
  const suggestions = searchTags(allTags.filter((t) => !selectedNames.has(t.name.toLowerCase())), inputValue)
    .slice(0, MAX_SUGGESTIONS)
  const knownNames = new Set(allTags.map((t) => t.name.toLowerCase()))
  const alreadyAdded = selectedNames.has(typed.toLowerCase())
  const canCreate = typed !== "" && !alreadyAdded && !knownNames.has(typed.toLowerCase())

  const options: Array<SelectedTag & { count?: number }> = [
    ...suggestions.map((t) => ({ id: t.id, name: t.name, count: t.article_count })),
    ...(canCreate ? [{ id: null, name: typed }] : []),
  ]
  // Enter takes a tag that starts with the typed text; otherwise it creates the typed one.
  const startsWithTyped = suggestions[0]?.name.toLowerCase().startsWith(typed.toLowerCase())
  const fallback = typed === "" || alreadyAdded ? -1 : startsWithTyped || !canCreate ? 0 : options.length - 1
  const highlighted = active ?? fallback

  const reset = () => {
    setInputValue("")
    setActive(null)
  }

  const add = ({ id, name }: SelectedTag) => {
    if (!selectedNames.has(name.toLowerCase())) onChange([...value, { id, name }])
    reset()
    inputRef.current?.focus()
  }

  const removeTag = (name: string) => {
    onChange(value.filter((t) => t.name.toLowerCase() !== name.toLowerCase()))
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      setOpen(true)
      if (options.length > 0) {
        const step = e.key === "ArrowDown" ? 1 : -1
        setActive((Math.max(highlighted, step === 1 ? -1 : 0) + step + options.length) % options.length)
      }
    } else if (e.key === "Enter") {
      e.preventDefault()
      if (open && options[highlighted]) add(options[highlighted])
    } else if (e.key === "Escape" && open) {
      e.stopPropagation() // keep the surrounding dialog open
      setOpen(false)
    } else if (e.key === "Backspace" && !inputValue && value.length > 0) {
      removeTag(value[value.length - 1].name)
    }
  }

  return (
    <div className="relative">
      <div
        className="flex flex-wrap gap-1.5 min-h-[2.5rem] rounded-md border border-input bg-background px-2 py-1.5 cursor-text focus-within:ring-2 focus-within:ring-ring"
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((tag) => (
          <Badge key={tag.name} variant="secondary" className="gap-1 pr-1">
            {tag.name}
            {tag.id === null && !knownNames.has(tag.name.toLowerCase()) && <span className="text-xs text-muted-foreground">(yeni)</span>}
            <button
              type="button"
              aria-label={`${tag.name} etiketini kaldır`}
              onClick={() => removeTag(tag.name)}
              className="rounded-full hover:bg-muted"
            >
              <X className="h-3 w-3" />
            </button>
          </Badge>
        ))}
        <input
          ref={inputRef}
          role="combobox"
          aria-label="Etiket ara veya ekle"
          aria-expanded={open && options.length > 0}
          aria-controls={listId}
          aria-activedescendant={open && highlighted >= 0 ? `${listId}-${highlighted}` : undefined}
          autoComplete="off"
          value={inputValue}
          onChange={(e) => {
            setInputValue(e.target.value)
            setActive(null)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={handleKeyDown}
          placeholder={value.length === 0 ? "Etiket ara veya ekle..." : ""}
          className="flex-1 min-w-[120px] bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      {open && options.length > 0 && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Etiketler"
          className="absolute left-0 top-full z-50 mt-1 max-h-64 w-full max-w-sm overflow-y-auto rounded-md border bg-popover p-1 shadow-md"
        >
          {options.map((option, i) => (
            <li
              key={option.id ?? "new"}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === highlighted}
              // Keeps the focus in the input, so the list isn't closed before the click counts
              onMouseDown={(e) => { e.preventDefault(); add(option) }}
              onMouseEnter={() => setActive(i)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                i === highlighted && "bg-accent",
                option.id === null && "text-primary"
              )}
            >
              {option.id === null ? (
                <>
                  <Plus className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">&ldquo;{option.name}&rdquo; oluştur</span>
                </>
              ) : (
                <>
                  <span className="flex-1 truncate">{option.name}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">{option.count}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

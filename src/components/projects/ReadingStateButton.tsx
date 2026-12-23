"use client"

import { useState } from "react"
import { useQueryClient } from "@tanstack/react-query"
import { BookCheck, BookPlus, BookOpen } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"
import { sendJson } from "@/lib/fetch-json"

export type ReadingState = "none" | "todo" | "done"

const STATES = {
  none: { next: "todo", icon: BookPlus, label: "Okunacaklara ekle", className: "text-muted-foreground" },
  todo: { next: "done", icon: BookOpen, label: "Okunacak — okundu işaretle", className: "text-amber-600" },
  done: { next: "none", icon: BookCheck, label: "Okundu — listeden çıkar", className: "text-green-600" },
} as const

/** Cycles an article through the project's shared reading list. */
export function ReadingStateButton({ projectId, articleId, state, canEdit }: {
  projectId: string; articleId: string; state: ReadingState; canEdit: boolean
}) {
  const queryClient = useQueryClient()
  const [saving, setSaving] = useState(false)
  const { next, icon: Icon, label, className } = STATES[state]
  if (!canEdit && state === "none") return null

  const update = async () => {
    setSaving(true)
    try {
      await sendJson(`/api/projects/${projectId}/reading-list`, "PUT", { article_id: articleId, state: next })
      await queryClient.invalidateQueries({ queryKey: ["project", projectId] })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Güncellenemedi")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Tooltip content={canEdit ? label : label.split(" — ")[0]}>
      <Button
        variant="ghost" size="icon" className={`h-7 w-7 ${className}`} aria-label={label}
        disabled={saving || !canEdit} onClick={update}
      >
        <Icon className="h-3.5 w-3.5" />
      </Button>
    </Tooltip>
  )
}

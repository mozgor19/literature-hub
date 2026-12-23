"use client"

import { useState } from "react"
import { Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"
import { EditArticleDialog, type EditableArticle } from "./EditArticleDialog"

interface Props {
  article: EditableArticle
  addedBy: string | null
  currentUserId: string
  isAdmin: boolean
}

export function EditArticleButton({ article, addedBy, currentUserId, isAdmin }: Props) {
  const [open, setOpen] = useState(false)

  const canEdit = isAdmin || addedBy === currentUserId
  if (!canEdit) return null

  return (
    <>
      <Tooltip content="Makaleyi düzenle">
        <Button size="sm" variant="outline" onClick={() => setOpen(true)} className="gap-1.5">
          <Pencil className="h-3.5 w-3.5" />
          Düzenle
        </Button>
      </Tooltip>
      {open && <EditArticleDialog article={article} open onOpenChange={setOpen} />}
    </>
  )
}

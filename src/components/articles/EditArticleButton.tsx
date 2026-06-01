"use client"

import { useState } from "react"
import { Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"
import { EditArticleDialog } from "./EditArticleDialog"

interface ArticleData {
  id: string
  title: string
  authors: string
  year: number | null
  abstract: string | null
  source_url: string | null
  notes: string | null
  git_repo_url: string | null
}

interface Props {
  article: ArticleData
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
      <EditArticleDialog article={article} open={open} onOpenChange={setOpen} />
    </>
  )
}

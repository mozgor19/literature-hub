"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { FolderInput } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"
import { MoveArticleDialog } from "./MoveArticleDialog"

interface Props {
  articleId: string
  articleTitle: string
  currentFieldId: string
  addedBy: string
  currentUserId: string
  isAdmin: boolean
}

export function MoveArticleButton({ articleId, articleTitle, currentFieldId, addedBy, currentUserId, isAdmin }: Props) {
  const [open, setOpen] = useState(false)
  const router = useRouter()

  const canMove = isAdmin || addedBy === currentUserId
  if (!canMove) return null

  return (
    <>
      <Tooltip content="Farklı alana taşı">
        <Button size="sm" variant="outline" onClick={() => setOpen(true)} className="gap-1.5">
          <FolderInput className="h-3.5 w-3.5" />
          Taşı
        </Button>
      </Tooltip>
      <MoveArticleDialog
        articleId={articleId}
        articleTitle={articleTitle}
        currentFieldId={currentFieldId}
        open={open}
        onOpenChange={setOpen}
        onSuccess={() => router.refresh()}
      />
    </>
  )
}

"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"

const KEY = "article-list-query"

/** Remember the current list filters for this browser tab. */
export function rememberList(): void {
  sessionStorage.setItem(KEY, window.location.search)
}

/** Back to the article list with the filters it was left with. */
export function BackToListLink() {
  const router = useRouter()
  return (
    <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
      <Link
        href="/articles"
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey) return
          e.preventDefault()
          router.push(`/articles${sessionStorage.getItem(KEY) ?? ""}`)
        }}
      >
        <ArrowLeft className="h-4 w-4 mr-1" />
        Makale Listesi
      </Link>
    </Button>
  )
}

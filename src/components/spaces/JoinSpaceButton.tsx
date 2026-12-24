"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { sendJson } from "@/lib/fetch-json"

export function JoinSpaceButton({ token }: { token: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [joining, setJoining] = useState(false)

  const join = async () => {
    setJoining(true)
    try {
      const { id } = await sendJson<{ id: string }>("/api/spaces/join", "POST", { token })
      await queryClient.invalidateQueries()
      router.replace(`/spaces/${id}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gruba katılınamadı")
      setJoining(false)
    }
  }

  return (
    <Button size="lg" className="w-full" onClick={join} disabled={joining}>
      {joining && <Loader2 className="h-4 w-4 animate-spin" />}
      Gruba katıl
    </Button>
  )
}

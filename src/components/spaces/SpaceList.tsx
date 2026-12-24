"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQueryClient } from "@tanstack/react-query"
import { Globe, Lock, Plus, UsersRound } from "lucide-react"
import { useSpaces, type SpaceSummary } from "@/components/sharing/useMembers"
import { SPACE_FIELDS } from "@/components/spaces/spaceFields"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { FormDialog } from "@/components/ui/form-dialog"
import { EmptyState, PageShell } from "@/components/ui/page-shell"
import { sendJson } from "@/lib/fetch-json"

/** The user's groups, then the public ones they could look at. */
export function SpaceList() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { data: spaces = [], isLoading, error } = useSpaces()
  const [creating, setCreating] = useState(false)
  const mine = spaces.filter((s) => s.role)
  const others = spaces.filter((s) => !s.role)

  const create = async (values: Record<string, string>) => {
    const space = await sendJson<{ id: string }>("/api/spaces", "POST", values)
    await queryClient.invalidateQueries({ queryKey: ["spaces"] })
    router.push(`/spaces/${space.id}`)
  }

  return (
    <PageShell
      title="Gruplar" subtitle="Birlikte makale topladığınız, not aldığınız ve proje yürüttüğünüz çalışma alanları"
      isLoading={isLoading} error={error}
      action={<Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" />Yeni Grup</Button>}
    >
      {mine.length === 0 ? (
        <EmptyState>
          <p className="font-medium text-foreground">Henüz bir grubunuz yok</p>
          <p className="mt-1">Bir grup açın, arkadaşlarınıza davet bağlantısını gönderin. Gruba eklediğiniz gizli makaleleri yalnızca üyeler görür.</p>
        </EmptyState>
      ) : <SpaceCards spaces={mine} />}
      {others.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Herkese açık diğer gruplar</h2>
          <SpaceCards spaces={others} />
        </section>
      )}
      {creating && (
        <FormDialog title="Yeni Grup" submitLabel="Oluştur" fields={SPACE_FIELDS} onSubmit={create} onClose={() => setCreating(false)} />
      )}
    </PageShell>
  )
}

function SpaceCards({ spaces }: { spaces: SpaceSummary[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {spaces.map((space) => (
        <Link key={space.id} href={`/spaces/${space.id}`} className="block">
          <Card className="h-full transition-shadow hover:shadow-md">
            <CardHeader>
              <div className="flex items-start gap-2">
                <UsersRound className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <CardTitle className="truncate text-base">{space.name}</CardTitle>
                  {space.description && <CardDescription className="mt-1 line-clamp-2">{space.description}</CardDescription>}
                </div>
                {space.visibility === "public"
                  ? <Globe className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Herkese açık" />
                  : <Lock className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Yalnızca üyeler" />}
              </div>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              {space.member_count} üye · {space.article_count} makale · {space.project_count} proje
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
  )
}

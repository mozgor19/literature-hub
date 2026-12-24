"use client"

import { useState } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { Plus, FolderOpen, Trash2, UsersRound } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { FormDialog } from "@/components/ui/form-dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { projectSpaceFields } from "@/components/projects/projectSpace"
import { useSpaces } from "@/components/sharing/useMembers"
import { DeleteProjectDialog } from "@/components/projects/DeleteProjectDialog"
import { formatDate } from "@/lib/utils"
import { Tooltip } from "@/components/ui/tooltip"
import type { DBProject } from "@/types/database"
import { fetchJson, sendJson } from "@/lib/fetch-json"

type ProjectWithCount = DBProject & { article_count: number; space?: { id: string; name: string } | null }

/** All projects, or those of one group. */
export function ProjectList({ spaceId, canCreate = true }: { spaceId?: string; canCreate?: boolean }) {
  const queryClient = useQueryClient()
  const [showCreate, setShowCreate] = useState(false)
  const [deleteDialog, setDeleteDialog] = useState<{ id: string; name: string } | null>(null)

  const { data: projects = [], isLoading } = useQuery<ProjectWithCount[]>({
    queryKey: spaceId ? ["projects", spaceId] : ["projects"],
    queryFn: () => fetchJson(`/api/projects${spaceId ? `?space=${spaceId}` : ""}`),
  })
  const { data: spaces = [] } = useSpaces()

  const create = async (values: Record<string, string>) => {
    const project = await sendJson<{ name: string }>("/api/projects", "POST", values)
    await Promise.all([["projects"], ["spaces"], ["activity-log"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    toast.success(`"${project.name}" projesi oluşturuldu`)
  }

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-36 w-full" />
        ))}
      </div>
    )
  }

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Create new card */}
        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="group flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-input bg-card p-8 text-muted-foreground hover:border-primary hover:text-primary transition-colors min-h-[144px]"
          >
            <Plus className="h-8 w-8" />
            <span className="text-sm font-medium">Yeni Proje</span>
          </button>
        )}

        {projects.map((project) => (
          <Card key={project.id} className="group relative hover:shadow-md transition-shadow">
            <Link href={`/projects/${project.id}`} className="block">
              <CardHeader>
                <div className="flex items-start gap-2">
                  <FolderOpen className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <CardTitle className="text-base truncate">{project.name}</CardTitle>
                    {project.description && (
                      <CardDescription className="mt-1 line-clamp-2">
                        {project.description}
                      </CardDescription>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {!spaceId && project.space && (
                  <p className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <UsersRound className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{project.space.name}</span>
                  </p>
                )}
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">
                    {project.article_count} makale
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatDate(project.created_at)}
                  </span>
                </div>
              </CardContent>
            </Link>
            <Tooltip content="Projeyi sil" side="top">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault()
                  setDeleteDialog({ id: project.id, name: project.name })
                }}
                className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity rounded-md p-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </Tooltip>
          </Card>
        ))}
      </div>

      {showCreate && (
        <FormDialog
          title="Yeni Proje Oluştur" submitLabel="Oluştur"
          fields={[
            { name: "name", label: "Proje Adı", required: true, placeholder: "Proje adı..." },
            { name: "description", label: "Açıklama (isteğe bağlı)", type: "textarea", placeholder: "Proje açıklaması..." },
            { name: "goals", label: "Hedefler (isteğe bağlı)", type: "textarea", placeholder: "Projenin hedefleri..." },
            ...projectSpaceFields(spaces, { space_id: spaceId }),
          ]}
          onSubmit={create} onClose={() => setShowCreate(false)}
        />
      )}

      {deleteDialog && (
        <DeleteProjectDialog
          open={true}
          onOpenChange={(open) => !open && setDeleteDialog(null)}
          projectId={deleteDialog.id}
          projectName={deleteDialog.name}
        />
      )}
    </>
  )
}

"use client"

import { useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import {
  FolderOpen, FolderClosed, Plus, Loader2,
  ChevronDown, ChevronRight, Trash2, Pencil, Check, X, ArrowUpFromLine, FolderInput,
  MoreHorizontal, List,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip } from "@/components/ui/tooltip"
import type { FieldArticle, FieldWithChildren } from "@/types/database"
import { MoveUpDeleteDialog } from "./MoveUpDeleteDialog"
import { PendingFieldActionsPanel } from "./PendingFieldActionsPanel"
import { FieldPathInput } from "./FieldPathInput"
import { FieldArticles } from "./FieldArticles"
import { MoveFieldDialog } from "./MoveFieldDialog"
import { fetchJson } from "@/lib/fetch-json"

interface FieldArticlesState {
  byField: Map<string, FieldArticle[]>
  state: "loading" | "error" | "ready"
  retry: () => void
}

/** Articles in the field and everything below it. */
function countArticles(field: FieldWithChildren, byField: Map<string, FieldArticle[]>): number {
  return field.children.reduce((sum, child) => sum + countArticles(child, byField), byField.get(field.id)?.length ?? 0)
}

// ── Recursive field node ──────────────────────────────────────────────────────

function FieldNode({
  field,
  depth,
  expanded,
  toggleExpand,
  onCreateChild,
  onDelete,
  onRename,
  onMoveUpDelete,
  onMove,
  deletingId,
  renamingId,
  articles,
}: {
  field: FieldWithChildren
  depth: number
  expanded: Set<string>
  toggleExpand: (id: string) => void
  onCreateChild: (parentId: string) => void
  onDelete: (id: string, name: string) => void
  onRename: (id: string, newName: string) => Promise<void>
  onMoveUpDelete: (id: string, name: string) => void
  onMove: (field: FieldWithChildren) => void
  deletingId: string | null
  renamingId: string | null
  articles: FieldArticlesState
}) {
  const articleCount = countArticles(field, articles.byField)
  const isExpanded = expanded.has(field.id)
  const hasChildren = field.children.length > 0

  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState(field.name)
  const inputRef = useRef<HTMLInputElement>(null)

  const startEdit = () => {
    setEditValue(field.name)
    setEditing(true)
    // After the menu that started the edit has closed
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  const cancelEdit = () => {
    setEditing(false)
    setEditValue(field.name)
  }

  const confirmEdit = async () => {
    const trimmed = editValue.trim()
    if (!trimmed || trimmed === field.name) { cancelEdit(); return }
    await onRename(field.id, trimmed)
    setEditing(false)
  }

  return (
    <div>
      {/* Row */}
      <div
        className="flex items-center gap-2 px-4 py-2.5 hover:bg-accent/30 transition-colors"
        style={{ paddingLeft: `${16 + depth * 20}px` }}
      >
        <button
          type="button"
          className="flex items-center gap-2 flex-1 text-left min-w-0"
          aria-expanded={isExpanded}
          onClick={() => !editing && toggleExpand(field.id)}
        >
          {isExpanded
            ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
            : <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />}
          {hasChildren
            ? <FolderOpen className="h-4 w-4 text-primary shrink-0" />
            : <FolderClosed className="h-4 w-4 text-muted-foreground shrink-0" />}

          {editing ? (
            <Input
              ref={inputRef}
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); confirmEdit() }
                if (e.key === "Escape") cancelEdit()
              }}
              onClick={(e) => e.stopPropagation()}
              className="h-7 text-sm py-0 px-2"
            />
          ) : (
            <span className={`text-sm truncate ${depth === 0 ? "font-medium" : ""}`}>
              {field.name}
            </span>
          )}

          {!editing && articleCount > 0 && (
            <span className="text-xs text-muted-foreground ml-1 shrink-0">{articleCount} makale</span>
          )}
        </button>

        {field.drive_folder_id && !editing && (
          <span className="text-xs text-muted-foreground hidden lg:inline shrink-0">Drive ✓</span>
        )}

        {editing ? (
          <>
            <Tooltip content="Kaydet">
              <Button
                variant="ghost" size="icon" className="h-7 w-7 text-green-600"
                disabled={renamingId === field.id}
                onClick={confirmEdit}
              >
                {renamingId === field.id
                  ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  : <Check className="h-3.5 w-3.5" />}
              </Button>
            </Tooltip>
            <Tooltip content="Vazgeç">
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={cancelEdit}>
                <X className="h-3.5 w-3.5" />
              </Button>
            </Tooltip>
          </>
        ) : (
          <>
            <Tooltip content="Bu alanın altına yeni bir alt alan ekle">
              <Button
                variant="ghost" size="sm" className="gap-1 text-xs h-7 shrink-0"
                onClick={() => onCreateChild(field.id)}
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Alt Alan</span>
              </Button>
            </Tooltip>

            {/* Everyone may use all of these; the server asks owners for approval where needed */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost" size="icon" aria-label={`${field.name} işlemleri`}
                  className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0"
                  disabled={deletingId === field.id}
                >
                  {deletingId === field.id
                    ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    : <MoreHorizontal className="h-4 w-4" />}
                </Button>
              </DropdownMenuTrigger>
              {/* Focus goes to the rename box or the dialog that was opened, not back to the button */}
              <DropdownMenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
                <DropdownMenuItem asChild>
                  <Link href={`/articles?field_id=${field.id}`}>
                    <List className="h-3.5 w-3.5 mr-2" />
                    Makaleleri listele
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={startEdit}>
                  <Pencil className="h-3.5 w-3.5 mr-2" />
                  Yeniden adlandır
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onMove(field)}>
                  <FolderInput className="h-3.5 w-3.5 mr-2" />
                  Başka bir alana taşı
                </DropdownMenuItem>
                {(field.parent_id || field.children.length === 0) && <DropdownMenuSeparator />}
                {field.parent_id && (
                  <DropdownMenuItem onSelect={() => onMoveUpDelete(field.id, field.name)}>
                    <ArrowUpFromLine className="h-3.5 w-3.5 mr-2" />
                    İçeriği üst alana taşı ve sil
                  </DropdownMenuItem>
                )}
                {field.children.length === 0 && (
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onSelect={() => onDelete(field.id, field.name)}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-2" />
                    Alanı ve Drive klasörünü sil
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>

      {/* Recursive children, then the field's own articles */}
      {isExpanded && (
        <div className="border-l border-border/40 ml-6">
          {field.children.map((child) => (
            <FieldNode
              key={child.id}
              field={child}
              depth={depth + 1}
              expanded={expanded}
              toggleExpand={toggleExpand}
              onCreateChild={onCreateChild}
              onDelete={onDelete}
              onRename={onRename}
              onMoveUpDelete={onMoveUpDelete}
              onMove={onMove}
              deletingId={deletingId}
              renamingId={renamingId}
              articles={articles}
            />
          ))}
          <FieldArticles
            articles={articles.byField.get(field.id) ?? []}
            state={articles.state}
            onRetry={articles.retry}
            depth={depth}
            hasChildren={hasChildren}
          />
        </div>
      )}
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export function FieldTree() {
  const queryClient = useQueryClient()

  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [showDialog, setShowDialog] = useState(false)
  const [newFieldName, setNewFieldName] = useState("")
  const [newFieldParentId, setNewFieldParentId] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [moveTarget, setMoveTarget] = useState<FieldWithChildren | null>(null)
  const [moveUpDeleteTarget, setMoveUpDeleteTarget] = useState<{ id: string; name: string } | null>(null)

  const { data: fields = [], isLoading } = useQuery<FieldWithChildren[]>({
    queryKey: ["fields"],
    queryFn: () => fetchJson("/api/fields"),
  })

  // Under "articles", so every change to an article also refreshes this list.
  const { data: allArticles, isError, refetch } = useQuery<FieldArticle[]>({
    queryKey: ["articles", "by-field"],
    queryFn: () => fetchJson("/api/fields/articles"),
  })
  const articles = useMemo<FieldArticlesState>(() => {
    const byField = new Map<string, FieldArticle[]>()
    for (const article of allArticles ?? []) {
      const list = byField.get(article.field_id)
      if (list) list.push(article)
      else byField.set(article.field_id, [article])
    }
    return {
      byField,
      state: allArticles ? "ready" : isError ? "error" : "loading",
      retry: () => void refetch(),
    }
  }, [allArticles, isError, refetch])

  const toggleExpand = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const openCreateDialog = (parentId: string | null) => {
    setNewFieldParentId(parentId)
    setNewFieldName("")
    setShowDialog(true)
  }

  function findField(nodes: FieldWithChildren[], id: string): FieldWithChildren | undefined {
    for (const n of nodes) {
      if (n.id === id) return n
      const found = findField(n.children, id)
      if (found) return found
    }
    return undefined
  }

  const handleCreate = async () => {
    if (!newFieldName.trim()) return
    setCreating(true)
    try {
      const res = await fetch("/api/fields", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newFieldName.trim(), parent_id: newFieldParentId }),
      })
      const data = await res.json() as { error?: string; name?: string }
      if (!res.ok) throw new Error(data.error)
      await queryClient.invalidateQueries({ queryKey: ["fields"] })
      await queryClient.invalidateQueries({ queryKey: ["activity-log"] })
      if (newFieldParentId) setExpanded((prev) => new Set([...prev, newFieldParentId!]))
      setShowDialog(false)
      toast.success(`"${data.name}" oluşturuldu`)
    } catch (err) {
      toast.error(String(err))
    } finally {
      setCreating(false)
    }
  }

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`"${name}" alanını silmek istediğinize emin misiniz? Drive klasörü de silinecek.`)) return
    setDeletingId(id)
    try {
      const res = await fetch(`/api/fields/${id}`, { method: "DELETE" })
      const data = await res.json() as { error?: string; warning?: string }
      if (!res.ok) { toast.error(data.error ?? "Silinemedi"); return }
      if (data.warning) toast.warning(data.warning)
      else toast.success(`"${name}" silindi`)
      await queryClient.invalidateQueries({ queryKey: ["fields"] })
      await queryClient.invalidateQueries({ queryKey: ["activity-log"] })
    } catch {
      toast.error("Bir hata oluştu")
    } finally {
      setDeletingId(null)
    }
  }

  const handleRename = async (id: string, newName: string) => {
    setRenamingId(id)
    try {
      const res = await fetch(`/api/fields/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName }),
      })
      const data = await res.json() as { error?: string; name?: string }
      if (!res.ok) { toast.error(data.error ?? "Yeniden adlandırılamadı"); return }
      // Rename updates drive_folder_path on articles — invalidate articles too
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["fields"] }),
        queryClient.invalidateQueries({ queryKey: ["articles"] }),
        queryClient.invalidateQueries({ queryKey: ["activity-log"] }),
      ])
      toast.success(`"${data.name}" olarak yeniden adlandırıldı`)
    } catch {
      toast.error("Bir hata oluştu")
    } finally {
      setRenamingId(null)
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    )
  }

  const parentLabel = newFieldParentId
    ? (findField(fields, newFieldParentId)?.name ?? "")
    : null

  return (
    <>
      <div className="space-y-2">
        {fields.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center">
              <p className="text-muted-foreground">Henüz alan yok.</p>
              <Button className="mt-4" onClick={() => openCreateDialog(null)}>
                <Plus className="h-4 w-4 mr-2" />
                İlk Alanı Oluştur
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="rounded-xl border overflow-hidden divide-y">
            {fields.map((field) => (
              <FieldNode
                key={field.id}
                field={field}
                depth={0}
                expanded={expanded}
                toggleExpand={toggleExpand}
                onCreateChild={openCreateDialog}
                onDelete={handleDelete}
                onRename={handleRename}
                onMoveUpDelete={(id, name) => setMoveUpDeleteTarget({ id, name })}
                onMove={setMoveTarget}
                deletingId={deletingId}
                renamingId={renamingId}
                articles={articles}
              />
            ))}
          </div>
        )}

        <Button variant="outline" className="w-full gap-2" onClick={() => openCreateDialog(null)}>
          <Plus className="h-4 w-4" />
          Yeni Ana Alan Oluştur
        </Button>
      </div>

      <PendingFieldActionsPanel />

      {moveTarget && (
        <MoveFieldDialog field={moveTarget} fields={fields} onClose={() => setMoveTarget(null)} />
      )}

      {moveUpDeleteTarget && (
        <MoveUpDeleteDialog
          fieldId={moveUpDeleteTarget.id}
          fieldName={moveUpDeleteTarget.name}
          open={!!moveUpDeleteTarget}
          onOpenChange={(o) => !o && setMoveUpDeleteTarget(null)}
          onSuccess={() => queryClient.invalidateQueries({ queryKey: ["fields"] })}
        />
      )}

      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {newFieldParentId ? "Yeni Alt Alan" : "Yeni Ana Alan"}
            </DialogTitle>
          </DialogHeader>
          {parentLabel && (
            <p className="text-sm text-muted-foreground">
              Üst alan: <span className="font-medium text-foreground">{parentLabel}</span>
            </p>
          )}
          <FieldPathInput
            value={newFieldName}
            onChange={setNewFieldName}
            fields={fields}
            parentId={newFieldParentId}
            placeholder="Alan adı veya Alan/Alt/Alt-Alt..."
            onSubmit={handleCreate}
          />
          <p className="text-xs text-muted-foreground">
            <span className="font-medium">/</span> ile ayrılmış yol girebilirsiniz: <span className="font-mono">Finans/Borsa/BIST</span>. Her seviye ayrı ayrı oluşturulur; zaten var olanlar yeniden kullanılır.
            Tab ile mevcut alanlar arasında tamamlama yapabilirsiniz.
            Google Drive&apos;da otomatik olarak klasörler oluşturulacak.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDialog(false)}>İptal</Button>
            <Button onClick={handleCreate} disabled={creating || !newFieldName.trim()}>
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              Oluştur
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

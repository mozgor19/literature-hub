"use client"

import { Globe, Lock } from "lucide-react"
import { CheckList } from "@/components/sharing/CheckList"
import { useMembers, useSpaces } from "@/components/sharing/useMembers"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import type { Visibility } from "@/types/database"

export interface Audience {
  visibility: Visibility
  userIds: string[]
  spaceIds: string[]
}

export const EVERYONE: Audience = { visibility: "public", userIds: [], spaceIds: [] }

const CHOICES = [
  { value: "public", icon: Globe, label: "Herkes", hint: "Uygulamadaki herkes görür" },
  { value: "restricted", icon: Lock, label: "Yalnızca seçtiklerim", hint: "Siz ve seçtiğiniz kişi ve gruplar" },
] as const

/** Who may see an article. */
export function AudienceFields({ value, onChange }: { value: Audience; onChange: (value: Audience) => void }) {
  const { data: spaces = [] } = useSpaces()
  const { data: members = [], isLoading } = useMembers()
  const groups = [
    ...spaces.filter((s) => s.role || value.spaceIds.includes(s.id)).map((s) => ({ id: s.id, name: s.name, note: `${s.member_count} üye` })),
    // Still listed, so that access given earlier never goes unnoticed.
    ...value.spaceIds.filter((id) => !spaces.some((s) => s.id === id)).map((id) => ({ id, name: "Artık üyesi olmadığınız bir grup" })),
  ]
  const restricted = value.visibility === "restricted"
  const alone = restricted && value.userIds.length === 0 && value.spaceIds.length === 0

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Kimler görebilsin?" className="grid gap-2 sm:grid-cols-2">
        {CHOICES.map(({ value: choice, icon: Icon, label, hint }) => (
          <button
            key={choice} type="button" role="radio" aria-checked={value.visibility === choice}
            onClick={() => onChange({ ...value, visibility: choice })}
            className={cn(
              "flex items-start gap-3 rounded-lg border p-3 text-left transition-colors hover:bg-accent",
              value.visibility === choice && "border-primary bg-primary/5"
            )}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span>
              <span className="block text-sm font-medium">{label}</span>
              <span className="block text-xs text-muted-foreground">{hint}</span>
            </span>
          </button>
        ))}
      </div>

      {groups.length > 0 && (
        <div className="space-y-2">
          <Label>{restricted ? "Gruplar" : "Gruba da ekle (isteğe bağlı)"}</Label>
          <CheckList
            label="Gruplar" empty="Henüz grubunuz yok" items={groups}
            selected={value.spaceIds} onChange={(spaceIds) => onChange({ ...value, spaceIds })}
          />
        </div>
      )}

      {restricted && (
        <div className="space-y-2">
          <Label>Kişiler</Label>
          <CheckList
            label="Kişiler" empty={isLoading ? "Yükleniyor…" : "Başka üye yok"} items={members}
            selected={value.userIds} onChange={(userIds) => onChange({ ...value, userIds })}
          />
          {alone && <p className="text-xs text-muted-foreground">Kimseyi seçmezseniz makaleyi yalnızca siz görürsünüz.</p>}
        </div>
      )}
    </div>
  )
}

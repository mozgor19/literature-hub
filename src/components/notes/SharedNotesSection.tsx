"use client"

import { useState } from "react"
import { UsersRound } from "lucide-react"
import { SharedNote } from "@/components/notes/SharedNote"
import { useSpaces } from "@/components/sharing/useMembers"
import { SectionCard } from "@/components/ui/section-card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const EVERYONE = "everyone"

/** Notes taken together on an article: one for all who see it, one for each of the user's groups. */
export function SharedNotesSection({ articleId }: { articleId: string }) {
  const [scope, setScope] = useState(EVERYONE)
  const [editing, setEditing] = useState(false)
  const { data: spaces = [] } = useSpaces()
  const mine = spaces.filter((s) => s.role)

  return (
    <SectionCard
      icon={UsersRound} title="Ortak not" note="birlikte yazılır"
      action={mine.length > 0 && (
        <Select value={scope} onValueChange={setScope} disabled={editing}>
          <SelectTrigger className="h-8 w-52 text-xs" aria-label="Kimlerle ortak not"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={EVERYONE}>Makaleyi gören herkes</SelectItem>
            {mine.map((s) => <SelectItem key={s.id} value={s.id}>Yalnızca {s.name}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
    >
      <SharedNote
        key={scope} onEditing={setEditing} articleId={articleId} spaceId={scope === EVERYONE ? undefined : scope}
        placeholder="Makale hakkında birlikte not alın. Markdown ve LaTeX yazabilirsiniz."
      />
    </SectionCard>
  )
}

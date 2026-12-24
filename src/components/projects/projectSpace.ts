import type { SpaceSummary } from "@/components/sharing/useMembers"
import type { FormField } from "@/components/ui/form-dialog"

/** The part of a project form that ties it to a group; empty while the user has none. */
export function projectSpaceFields(
  spaces: SpaceSummary[], current: { space_id?: string | null; visibility?: string }
): FormField[] {
  const mine = spaces.filter((s) => s.role)
  if (mine.length === 0) return []
  return [
    {
      name: "space_id", label: "Grup", type: "select", initial: current.space_id, placeholder: "Gruba bağlı değil",
      options: mine.map((s) => ({ value: s.id, label: s.name })),
      hint: "Grubun üyeleri projeyi birlikte düzenler.",
    },
    {
      name: "visibility", label: "Kimler görebilsin?", type: "select", placeholder: "Yalnızca grup üyeleri",
      initial: current.space_id && current.visibility === "public" ? "public" : "",
      options: [{ value: "public", label: "Herkes" }],
      hint: "Gruba bağlı olmayan projeleri herkes görür.",
    },
  ]
}

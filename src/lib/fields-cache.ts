import { unstable_cache } from "next/cache"
import { supabase } from "@/lib/supabase"
import { fieldSubtree } from "@/lib/fields"
import type { DBField, FieldWithChildren } from "@/types/database"

function buildFieldTree(flat: DBField[], parentId: string | null = null): FieldWithChildren[] {
  return flat
    .filter((f) => f.parent_id === parentId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((f) => ({ ...f, children: buildFieldTree(flat, f.id) }))
}

/** The field tree. Fields change rarely: cached, and expired by `revalidateFields`. */
export const getCachedFields = unstable_cache(
  async (): Promise<FieldWithChildren[]> => {
    const { data, error } = await supabase.from("fields").select("*")
    if (error) throw new Error(error.message)
    return buildFieldTree(data ?? [])
  },
  ["fields-tree"],
  { tags: ["fields"], revalidate: 300 }
)

/** A field and all its descendants, without a database round trip. */
export async function getSubtreeFieldIds(fieldId: string): Promise<string[]> {
  return fieldSubtree(fieldId, await getCachedFields())
}

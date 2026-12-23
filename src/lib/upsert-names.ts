import { supabase } from "@/lib/supabase"

/**
 * Upsert rows into a `name`-unique table and return their IDs in input order.
 *
 * Names are de-duplicated first: Postgres rejects an upsert that touches the
 * same row twice ("cannot affect row a second time").
 */
export async function upsertNames(
  table: "authors" | "organizations" | "tags",
  names: string[],
  normalize: (name: string) => string = (n) => n
): Promise<string[]> {
  const unique = [...new Set(names.map((n) => normalize(n.trim())).filter(Boolean))]
  if (unique.length === 0) return []

  const { data, error } = await supabase
    .from(table)
    .upsert(unique.map((name) => ({ name })), { onConflict: "name" })
    .select("id, name")
  if (error) throw new Error(error.message)

  const idByName = new Map((data ?? []).map((row) => [row.name, row.id]))
  return unique.map((name) => idByName.get(name)).filter((id): id is string => !!id)
}

import type { FieldWithChildren } from "@/types/database"

type FlatField = { id: string; name: string; parent_id: string | null }

/** Walk the tree to find the full breadcrumb path for a given field ID. */
export function buildFieldPath(id: string, nodes: FieldWithChildren[]): string {
  function walk(nodes: FieldWithChildren[], ancestors: string[]): string | null {
    for (const n of nodes) {
      if (n.id === id) return [...ancestors, n.name].join(" / ")
      const found = walk(n.children, [...ancestors, n.name])
      if (found) return found
    }
    return null
  }
  return walk(nodes, []) ?? ""
}

/** Build the breadcrumb path from a flat field list (for server components). */
export function buildFieldPathFlat(id: string, flat: FlatField[]): string {
  const byId = Object.fromEntries(flat.map((f) => [f.id, f]))
  const parts: string[] = []
  let curr: FlatField | undefined = byId[id]
  while (curr) {
    parts.unshift(curr.name)
    curr = curr.parent_id ? byId[curr.parent_id] : undefined
  }
  return parts.length > 0 ? parts.join(" / ") : "—"
}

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

/** Flatten the field tree into indented labels (for dropdown options). */
export function flattenFields(fields: FieldWithChildren[], depth = 0): Array<{ id: string; label: string }> {
  return fields.flatMap((f) => [
    { id: f.id, label: "  ".repeat(depth) + (depth > 0 ? "↳ " : "") + f.name },
    ...flattenFields(f.children, depth + 1),
  ])
}

/** IDs from the root down to the field itself; empty when it is not in the tree. */
export function fieldAncestry(id: string, nodes: FieldWithChildren[]): string[] {
  for (const n of nodes) {
    if (n.id === id) return [n.id]
    const below = fieldAncestry(id, n.children)
    if (below.length > 0) return [n.id, ...below]
  }
  return []
}

/** IDs of a field and everything below it. */
export function fieldSubtree(id: string, nodes: FieldWithChildren[]): string[] {
  const collect = (node: FieldWithChildren): string[] => [node.id, ...node.children.flatMap(collect)]
  const find = (list: FieldWithChildren[]): FieldWithChildren | undefined => {
    for (const node of list) {
      const found = node.id === id ? node : find(node.children)
      if (found) return found
    }
  }
  const field = find(nodes)
  return field ? collect(field) : [id]
}

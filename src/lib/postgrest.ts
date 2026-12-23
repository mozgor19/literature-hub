/**
 * Build a PostgREST `or` filter that matches `term` in any of the columns.
 *
 * The value is double-quoted, so commas, dots and parentheses typed by the user
 * stay part of the search text instead of being parsed as filter syntax.
 */
export function ilikeAny(columns: string[], term: string): string {
  const pattern = `%${escapeLike(term)}%`.replace(/[\\"]/g, "\\$&")
  return columns.map((column) => `${column}.ilike."${pattern}"`).join(",")
}

/** Escape LIKE wildcards. PostgREST reads `*` as `%`, so it becomes a single-character match. */
export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, "\\$&").replace(/\*/g, "_")
}

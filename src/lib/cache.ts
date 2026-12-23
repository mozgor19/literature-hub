import { revalidateTag } from "next/cache"

/**
 * Expire the cached field tree immediately.
 *
 * The "max" profile serves the stale tree once more while refreshing in the
 * background, so the client's refetch right after a create/rename/delete would
 * still show the old tree. `{ expire: 0 }` makes the next read a cache miss.
 */
export function revalidateFields(): void {
  revalidateTag("fields", { expire: 0 })
}

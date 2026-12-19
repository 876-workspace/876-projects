import type { ResourceListLoad } from './types'

/**
 * A `ResourceList` loader for rows the server already loaded in full (a list
 * with no paging, such as cycles or labels): one page with everything and no
 * more to load. Projects only; see `SOURCE.md`.
 */
export function heldRows<Row>(rows: readonly Row[]): ResourceListLoad<Row> {
  return async () => ({
    data: { data: [...rows], has_more: false },
    error: null,
  })
}

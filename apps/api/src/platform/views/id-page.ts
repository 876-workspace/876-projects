export type IdPageRequest = {
  startingAfter?: string
  endingBefore?: string
  limit: number
}

/**
 * One page of an ordered list of IDs. The database sorts every match and the
 * page is cut from that order, so any sort pages without repeating or losing a
 * row, empty values included. An unknown cursor gives an empty page.
 */
export function pageOfIds(
  ids: readonly string[],
  { startingAfter, endingBefore, limit }: IdPageRequest
): { ids: string[]; hasMore: boolean } {
  const cursor = startingAfter ?? endingBefore
  if (cursor === undefined)
    return { ids: ids.slice(0, limit), hasMore: ids.length > limit }
  const at = ids.indexOf(cursor)
  if (at < 0) return { ids: [], hasMore: false }
  if (startingAfter !== undefined)
    return {
      ids: ids.slice(at + 1, at + 1 + limit),
      hasMore: at + 1 + limit < ids.length,
    }
  const from = Math.max(at - limit, 0)
  return { ids: ids.slice(from, at), hasMore: from > 0 }
}

/** Rows in the order of their IDs, as a database `in` query returns none. */
export function inIdOrder<T extends { id: string }>(
  rows: readonly T[],
  ids: readonly string[]
): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]))
  return ids.flatMap((id) => byId.get(id) ?? [])
}

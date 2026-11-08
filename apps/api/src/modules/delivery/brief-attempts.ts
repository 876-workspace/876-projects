/**
 * Orders the Executions of one Brief as attempts 1..N: by creation time, then
 * by depth in the continuation chain (attempts created in the same second),
 * then by id. The single source of attempt numbering for the API.
 */
export function sortBriefAttempts<
  T extends {
    id: string
    createdAt: bigint
    continuationOfExecutionId?: string | null
  },
>(rows: T[]): T[] {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const depthOf = (row: T): number => {
    let depth = 0
    const seen = new Set<string>([row.id])
    let cur = row.continuationOfExecutionId
      ? byId.get(row.continuationOfExecutionId)
      : undefined
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id)
      depth += 1
      cur = cur.continuationOfExecutionId
        ? byId.get(cur.continuationOfExecutionId)
        : undefined
    }
    return depth
  }
  const depths = new Map(rows.map((r) => [r.id, depthOf(r)]))
  return [...rows].sort((a, b) => {
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1
    const da = depths.get(a.id) ?? 0
    const db = depths.get(b.id) ?? 0
    if (da !== db) return da - db
    return a.id.localeCompare(b.id)
  })
}

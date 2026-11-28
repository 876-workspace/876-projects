/**
 * Orders the Executions of one Brief as attempts 1..N: by creation time, then
 * by depth in the continuation chain (attempts created in the same second),
 * then by id. The single source of attempt numbering for the API.
 */
export function sortBriefAttempts<
  T extends {
    id: string
    createdAt: bigint | number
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
    const ca = BigInt(a.createdAt)
    const cb = BigInt(b.createdAt)
    if (ca !== cb) return ca < cb ? -1 : 1
    const da = depths.get(a.id) ?? 0
    const db = depths.get(b.id) ?? 0
    if (da !== db) return da - db
    return a.id.localeCompare(b.id)
  })
}

export type DerivedBriefKind =
  | 'research'
  | 'review'
  | 'verification'
  | 'plan'
  | 'documentation'
  | 'other'
  | 'implementation'

export function roleForBriefKind(kind: string | null | undefined): string {
  switch (kind) {
    case 'research':
      return 'researcher'
    case 'review':
      return 'reviewer'
    case 'verification':
      return 'verifier'
    case 'plan':
      return 'planner'
    case 'documentation':
      return 'documenter'
    case 'implementation':
    default:
      return 'implementer'
  }
}

export function briefKindForRole(
  role: string | null | undefined
): DerivedBriefKind {
  switch (role) {
    case 'researcher':
      return 'research'
    case 'reviewer':
      return 'review'
    case 'verifier':
      return 'verification'
    case 'planner':
      return 'plan'
    case 'documenter':
      return 'documentation'
    case 'implementer':
    default:
      return 'implementation'
  }
}

/**
 * A phase has one Brief without a parent (a database index keeps it so); child
 * Briefs only split it. Nothing here depends on the order of the rows.
 */
export function phaseRootBrief<T extends { parentBriefId?: string | null }>(
  rows: readonly T[]
): T | null {
  return rows.find((row) => !row.parentBriefId) ?? null
}

export function isBriefClosedForAttempts(brief: {
  status: string
  closedAt: bigint | number | null
}): boolean {
  return (
    brief.closedAt !== null ||
    brief.status === 'completed'
  )
}

export function resolveLatestBriefAttemptId<
  T extends {
    id: string
    createdAt: bigint | number
    continuationOfExecutionId?: string | null
  },
>(attempts: readonly T[], excludeExecutionId?: string | null): string | null {
  const ordered = sortBriefAttempts([...attempts])
  const filtered = excludeExecutionId
    ? ordered.filter((item) => item.id !== excludeExecutionId)
    : ordered
  return filtered.at(-1)?.id ?? null
}

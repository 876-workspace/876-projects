import { ACTIVITY_FILTERS } from '@876/projects/activity-kinds'
import { z } from 'zod'

/** The `kind` and `actor` parameters every history read accepts. */
export const activityFilterShape = {
  kind: z.enum(ACTIVITY_FILTERS).optional(),
  actor: z.string().trim().min(1).max(200).optional(),
}

export type ActivityBound = { createdAt: bigint; id: string }

export const newestFirst = [
  { createdAt: 'desc' as const },
  { id: 'desc' as const },
]

/** Rows that come after `bound` in newest-first order. */
export function beforeActivity(bound: ActivityBound | null) {
  if (!bound) return {}
  return {
    OR: [
      { createdAt: { lt: bound.createdAt } },
      { createdAt: bound.createdAt, id: { lt: bound.id } },
    ],
  }
}

/** Merges rows from several tables into one newest-first page. */
export function mergeNewest<T extends { createdAt: bigint; id: string }>(
  rows: readonly T[],
  take: number
): T[] {
  return [...rows]
    .sort((left, right) => {
      if (left.createdAt !== right.createdAt)
        return left.createdAt > right.createdAt ? -1 : 1
      return left.id > right.id ? -1 : left.id < right.id ? 1 : 0
    })
    .slice(0, take)
}

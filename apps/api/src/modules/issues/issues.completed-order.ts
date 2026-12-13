import type { Prisma } from '../../db/generated/prisma/client.js'

export type CompletedIssueCursor = { id: string; completedAt: bigint | null }

export function completedIssueOrder(
  backwards = false
): Prisma.IssueOrderByWithRelationInput[] {
  return [
    {
      completedAt: {
        sort: backwards ? 'asc' : 'desc',
        nulls: backwards ? 'first' : 'last',
      },
    },
    { id: backwards ? 'asc' : 'desc' },
  ]
}

/** Keyset comparator for the public DESC NULLS LAST, id DESC order. */
export function completedIssueCursorWhere(
  cursor: CompletedIssueCursor,
  backwards: boolean
): Prisma.IssueWhereInput {
  const id = backwards ? { gt: cursor.id } : { lt: cursor.id }
  if (cursor.completedAt === null) {
    const same = { completedAt: null, id }
    return backwards ? { OR: [{ completedAt: { not: null } }, same] } : same
  }
  const range = backwards
    ? { gt: cursor.completedAt }
    : { lt: cursor.completedAt }
  return {
    OR: [
      { completedAt: range },
      { completedAt: cursor.completedAt, id },
      ...(!backwards ? [{ completedAt: null }] : []),
    ],
  }
}

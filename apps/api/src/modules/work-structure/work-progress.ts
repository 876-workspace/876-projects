import type { WorkProgress } from '@876/projects/contracts'

import { prisma } from '../../db/index.js'

const DONE = { workflowState: { is: { category: 'completed' } } }
const COUNTED = { workflowState: { is: { category: { not: 'canceled' } } } }

/**
 * Work done out of all work for many Goals or Task lists at once, in two
 * queries however many there are. Canceled Issues count as neither.
 */
export async function workProgressBy(
  tenantId: string,
  column: 'goalId' | 'taskListId',
  ids: string[]
): Promise<(id: string) => WorkProgress> {
  const where = { tenantId, deletedAt: null, [column]: { in: ids } }
  const count = async (extra: object) => {
    const rows = (await prisma.issue.groupBy({
      by: [column],
      where: { ...where, ...extra },
      _count: { _all: true },
    })) as unknown as Array<
      Record<string, string | null> & { _count: { _all: number } }
    >
    return new Map(rows.map((row) => [row[column], row._count._all]))
  }
  const [total, completed] = await Promise.all([count(COUNTED), count(DONE)])
  return (id) => ({
    total: total.get(id) ?? 0,
    completed: completed.get(id) ?? 0,
  })
}

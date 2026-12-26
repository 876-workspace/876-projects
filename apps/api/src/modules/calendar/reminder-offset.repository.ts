import { prisma } from '../../db/index.js'

export type Offset = {
  tenantId: string
  reminderId: string
  targetKind: string
  targetId: string
  userId: string
  minutes: number
  paused: boolean
}

export async function readOffsets(tenantId: string, ids: string[]) {
  if (!ids.length) return new Map<string, number>()
  const rows = await prisma.reminderOffset.findMany({
    where: { tenantId, reminderId: { in: ids } },
    select: { reminderId: true, minutes: true },
  })
  return new Map(rows.map((row) => [row.reminderId, row.minutes]))
}

/**
 * `userId` limits the delete to that person's row. Work answers "not found" for
 * a reminder it hides, so that answer alone says nothing about another person's.
 */
export function forgetOffset(
  tenantId: string,
  reminderId: string,
  userId?: string
) {
  return prisma.reminderOffset.deleteMany({
    where: { tenantId, reminderId, ...(userId ? { userId } : {}) },
  })
}

export function saveOffset(row: Offset) {
  return prisma.reminderOffset.upsert({
    where: { reminderId: row.reminderId, tenantId: row.tenantId },
    create: row,
    update: { ...row, pending: false, revision: { increment: 1 } },
  })
}

export async function pendingOffsets(limit: number) {
  const now = new Date()
  const rows = await prisma.reminderOffset.findMany({
    where: { pending: true, retryAt: { lte: now } },
    orderBy: { retryAt: 'asc' },
    take: limit,
    include: { tenant: { select: { organizationId: true } } },
  })
  const claimed = []
  for (const row of rows) {
    const result = await prisma.reminderOffset.updateMany({
      where: {
        reminderId: row.reminderId,
        revision: row.revision,
        pending: true,
        retryAt: { lte: now },
      },
      data: { retryAt: new Date(now.getTime() + 60000) },
    })
    if (result.count) claimed.push(row)
  }
  return claimed
}

export function finishOffset(
  row: Offset & { revision: number },
  deleted: boolean,
  paused: boolean
) {
  const where = {
    tenantId: row.tenantId,
    reminderId: row.reminderId,
    revision: row.revision,
  }
  return deleted
    ? prisma.reminderOffset.deleteMany({ where })
    : prisma.reminderOffset.updateMany({
        where,
        data: { pending: false, paused },
      })
}

export async function targetExists({ tenantId, targetKind, targetId }: Offset) {
  const where = { tenantId, id: targetId, deletedAt: null }
  if (targetKind === 'issue') return prisma.issue.count({ where })
  if (targetKind === 'goal') return prisma.goal.count({ where })
  return prisma.projectEventLink.count({
    where: { tenantId, eventId: targetId },
  })
}

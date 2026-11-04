import { assignIssueStructure } from '../issues/index.js'
import { prisma } from '../../db/index.js'

export async function listCycles(tenantId: string, projectId?: string) {
  return prisma.cycle.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...(projectId ? { projectId } : {}),
    },
    orderBy: [{ startsAt: 'asc' }, { number: 'asc' }],
  })
}

export async function retrieveCycle(tenantId: string, id: string) {
  return prisma.cycle.findFirst({
    where: { tenantId, id, deletedAt: null },
  })
}

export async function retrieveCycleByNumber(tenantId: string, number: number) {
  return prisma.cycle.findFirst({
    where: { tenantId, number, deletedAt: null },
  })
}

export async function maxCycleNumber(tenantId: string) {
  const row = await prisma.cycle.findFirst({
    where: { tenantId },
    orderBy: { number: 'desc' },
    select: { number: true },
  })
  return row?.number ?? 0
}

export async function createCycle(
  data: Parameters<typeof prisma.cycle.create>[0]['data']
) {
  return prisma.cycle.create({ data })
}

export async function updateCycle(
  id: string,
  data: Parameters<typeof prisma.cycle.update>[0]['data']
) {
  return prisma.cycle.update({ where: { id }, data })
}

export async function softDeleteCycle(id: string, deletedAt: bigint) {
  return prisma.cycle.update({
    where: { id },
    data: { deletedAt, updatedAt: deletedAt },
  })
}

export async function cycleProgress(tenantId: string, cycleId: string) {
  const where = { tenantId, cycleId, deletedAt: null }
  const [total, completedRows] = await Promise.all([
    prisma.issue.count({ where }),
    prisma.issue.findMany({
      where: {
        ...where,
        workflowState: { is: { category: 'completed' } },
      },
      select: { id: true, estimate: true, completedAt: true },
    }),
  ])
  const completed = completedRows.length
  const estimatePoints = await prisma.issue.aggregate({
    where,
    _sum: { estimate: true },
  })
  const completedEstimatePoints = completedRows.reduce(
    (sum, row) => sum + (row.estimate ?? 0),
    0
  )
  return {
    total,
    completed,
    estimatePoints: estimatePoints._sum.estimate ?? 0,
    completedEstimatePoints,
  }
}

export async function cycleThroughput(
  tenantId: string,
  cycleId: string,
  startsAt: bigint | number,
  endsAt: bigint | number
) {
  const start = BigInt(startsAt)
  const end = BigInt(endsAt)
  const completedInWindow = await prisma.issue.count({
    where: {
      tenantId,
      cycleId,
      deletedAt: null,
      completedAt: { gte: start, lte: end },
    },
  })
  return { completedInWindow }
}

export async function assignIssuesToCycle(
  tenantId: string,
  cycle: { id: string; projectId: string | null },
  issueIds: string[],
  actorUserId: string | null,
  timestamp: bigint
) {
  // The Issue domain owns mutation timestamps.
  void timestamp
  return assignIssueStructure(
    tenantId,
    issueIds,
    { cycleId: cycle.id },
    actorUserId,
    { projectId: cycle.projectId }
  )
}

export async function unassignIssueFromCycle(
  tenantId: string,
  cycleId: string,
  issueId: string,
  actorUserId: string | null,
  timestamp: bigint
) {
  // The Issue domain owns mutation timestamps.
  void timestamp
  return assignIssueStructure(
    tenantId,
    [issueId],
    { cycleId: null },
    actorUserId,
    { cycleId }
  )
}

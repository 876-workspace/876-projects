import { assignIssueStructure } from '../issues/index.js'
import { prisma } from '../../db/index.js'

export async function listCycles(
  tenantId: string,
  projectId?: string,
  teamId?: string
) {
  return prisma.cycle.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...(projectId ? { projectId } : {}),
      ...(teamId ? { teamId } : {}),
    },
    orderBy: [{ startsAt: 'asc' }, { number: 'asc' }],
  })
}

export async function listTeamCycles(tenantId: string, teamId: string) {
  return prisma.cycle.findMany({
    where: { tenantId, teamId, deletedAt: null },
    orderBy: [{ startsAt: 'asc' }, { number: 'asc' }],
  })
}

export async function retrieveCycle(tenantId: string, id: string) {
  return prisma.cycle.findFirst({
    where: { tenantId, id, deletedAt: null },
  })
}

export async function isTeamCycleEnabled(tenantId: string, teamId: string) {
  const settings = await prisma.teamCycleSettings.findUnique({ where: { tenantId_teamId: { tenantId, teamId } }, select: { enabled: true } })
  return settings?.enabled ?? false
}

export async function retrieveCycleByNumber(tenantId: string, number: number) {
  return prisma.cycle.findFirst({
    where: { tenantId, teamId: null, number, deletedAt: null },
  })
}

export async function maxCycleNumber(tenantId: string) {
  const row = await prisma.cycle.findFirst({
    where: { tenantId, teamId: null },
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

export async function softDeleteCycle(
  tenantId: string,
  id: string,
  deletedAt: bigint
): Promise<'deleted' | 'assigned-issues' | 'missing'> {
  return prisma.$transaction(
    async (tx) => {
      // The Issue assignment trigger takes FOR SHARE on this same live row.
      // Check membership AFTER acquiring the lock so a concurrent assignment
      // cannot pass validation while the cycle is being deleted.
      const [cycle] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id
      FROM projects_cycles
      WHERE tenant_id = ${tenantId} AND id = ${id} AND deleted_at IS NULL
      FOR UPDATE
    `
      if (!cycle) return 'missing'
      const assigned = await tx.issue.findFirst({
        where: { tenantId, cycleId: id },
        select: { id: true },
      })
      if (assigned) return 'assigned-issues'

      await tx.cycle.update({
        where: { tenantId_id: { tenantId, id } },
        data: { deletedAt, updatedAt: deletedAt },
      })
      return 'deleted'
    },
    { isolationLevel: 'ReadCommitted' }
  )
}

export async function cycleProgress(tenantId: string, cycleId: string, startsAt: bigint | number, endsAt: bigint | number) {
  const where = { tenantId, cycleId, deletedAt: null }
  const [rows, changes] = await Promise.all([
    prisma.issue.findMany({
      where,
      select: { estimate: true, workflowState: { select: { category: true } } },
    }),
    prisma.issueEvent.findMany({
      where: { tenantId, type: 'cycle-changed', createdAt: { gte: BigInt(startsAt), lt: BigInt(endsAt) }, OR: [{ fromValue: cycleId }, { toValue: cycleId }] },
      select: { fromValue: true, toValue: true },
    }),
  ])
  const startedRows = rows.filter((row) => row.workflowState.category === 'started')
  const completedRows = rows.filter((row) => row.workflowState.category === 'completed')
  const sum = (items: typeof rows) => items.reduce((total, row) => total + (row.estimate ?? 0), 0)
  return {
    total: rows.length,
    started: startedRows.length,
    completed: completedRows.length,
    estimatePoints: sum(rows),
    startedEstimatePoints: sum(startedRows),
    completedEstimatePoints: sum(completedRows),
    scopeAdded: changes.filter((event) => event.toValue === cycleId && event.fromValue !== cycleId).length,
    scopeRemoved: changes.filter((event) => event.fromValue === cycleId && event.toValue !== cycleId).length,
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

import { prisma } from '../../db/index.js'

/** Bounded reads for the "Why it is this way" panel. Nothing here writes. */

export function listChangingRuns(
  tenantId: string,
  projectId: string,
  runIds: string[],
  limit: number
) {
  if (runIds.length === 0) return Promise.resolve([])
  return prisma.run.findMany({
    where: { tenantId, projectId, id: { in: runIds } },
    select: {
      id: true,
      title: true,
      completedAt: true,
      issueId: true,
      issue: { select: { identifier: true } },
    },
    orderBy: [{ completedAt: { sort: 'desc', nulls: 'last' } }, { id: 'desc' }],
    take: limit,
  })
}

export function listImplementationReports(tenantId: string, runIds: string[]) {
  if (runIds.length === 0) return Promise.resolve([])
  return prisma.executionReport.findMany({
    where: {
      tenantId,
      kind: 'implementation',
      status: 'final',
      execution: { runId: { in: runIds } },
    },
    select: { bodyMarkdown: true, execution: { select: { runId: true } } },
    take: 200,
  })
}

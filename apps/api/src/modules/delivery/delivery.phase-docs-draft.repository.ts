import { prisma } from '../../db/index.js'

/** Bounded reads for the computed phase docs draft. Nothing here writes. */

export function listIssues(tenantId: string, issueIds: string[]) {
  if (issueIds.length === 0) return Promise.resolve([])
  return prisma.issue.findMany({
    where: { tenantId, id: { in: issueIds }, deletedAt: null },
    select: { id: true, identifier: true, title: true },
  })
}

/** Accepted, non-superseded plan- and phase-scoped Decisions (no Run). */
export function listAcceptedDecisions(
  tenantId: string,
  scope: { planId: string; phaseId: string },
  limit: number
) {
  return prisma.decision.findMany({
    where: {
      tenantId,
      runId: null,
      status: 'accepted',
      supersededById: null,
      OR: [{ phaseId: scope.phaseId }, { planId: scope.planId, phaseId: null }],
    },
    select: { id: true, title: true, phaseId: true, decisionMarkdown: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })
}

export function listCompletedExecutions(
  tenantId: string,
  phaseId: string,
  limit: number,
  startingAfter?: string
) {
  return prisma.execution.findMany({
    where: {
      tenantId,
      status: 'completed',
      brief: { phaseId },
    },
    select: {
      id: true,
      runId: true,
      reportSummary: true,
      sessionTitle: true,
      brief: { select: { title: true } },
      reports: {
        where: {
          tenantId,
          kind: 'implementation',
          status: 'final',
          result: 'completed',
        },
        select: { bodyMarkdown: true },
        orderBy: { sequence: 'asc' },
      },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
    ...(startingAfter ? { cursor: { id: startingAfter }, skip: 1 } : {}),
  })
}

export async function listChangedPaths(
  tenantId: string,
  runIds: string[],
  limit: number
): Promise<string[]> {
  if (runIds.length === 0) return []
  const rows = await prisma.repositoryChangedPath.findMany({
    where: { tenantId, change: { runId: { in: runIds }, invalidatedAt: null } },
    select: { path: true },
    distinct: ['path'],
    orderBy: { path: 'asc' },
    take: limit,
  })
  return rows.map((row) => row.path)
}

import { formatProjectDecisionNumber } from '@876/projects/decision-mentions'
import { prisma } from '../../db/index.js'
import { ownerEntitiesForPaths } from './docs.requirements.repository.js'

/** Bounded reads for the "What changed" view. Nothing here writes. */

export const CHANGES_SCAN_BATCH = 50
export const CHANGES_MAX_BATCHES = 10
const MAX_ENTITIES = 1000
const MAX_PATHS_PER_RUN = 200
const MAX_REPORTS = 200
const MAX_EXECUTIONS = 500
const MAX_REVISIONS = 500
const MAX_DECISIONS = 200

export interface RunCursor {
  completedAt: bigint
  id: string
}

export function listProjectEntityTree(tenantId: string, projectId: string) {
  return prisma.softwareEntity.findMany({
    where: { tenantId, projectId, archivedAt: null },
    select: { id: true, key: true, parentEntityId: true },
    orderBy: [{ key: 'asc' }, { id: 'asc' }],
    take: MAX_ENTITIES,
  })
}

/** Completed Runs of the Project, newest first, after the cursor. */
export function listCompletedRuns(
  tenantId: string,
  projectId: string,
  after: RunCursor | null,
  limit: number
) {
  return prisma.run.findMany({
    where: {
      tenantId,
      projectId,
      status: 'completed',
      completedAt: after ? { lte: after.completedAt } : { not: null },
      ...(after
        ? {
            NOT: {
              completedAt: after.completedAt,
              id: { gte: after.id },
            },
          }
        : {}),
    },
    select: {
      id: true,
      title: true,
      completedAt: true,
      startedAt: true,
      createdAt: true,
      issueId: true,
      issue: { select: { identifier: true } },
    },
    orderBy: [{ completedAt: 'desc' }, { id: 'desc' }],
    take: limit,
  })
}

/** Entities that own at least one changed path of each Run. */
export async function ownedEntitiesByRun(
  tenantId: string,
  projectId: string,
  runIds: string[]
): Promise<Map<string, Set<string>>> {
  const result = new Map<string, Set<string>>()
  if (runIds.length === 0) return result
  const changes = await prisma.repositoryChange.findMany({
    where: { tenantId, runId: { in: runIds }, invalidatedAt: null },
    select: {
      runId: true,
      changedPaths: {
        select: { path: true },
        take: MAX_PATHS_PER_RUN,
      },
    },
  })
  const pathsByRun = new Map<string, Set<string>>()
  for (const change of changes) {
    if (!change.runId) continue
    const paths = pathsByRun.get(change.runId) ?? new Set<string>()
    for (const item of change.changedPaths) paths.add(item.path)
    pathsByRun.set(change.runId, paths)
  }
  const allPaths = [...new Set([...pathsByRun.values()].flatMap((s) => [...s]))]
  const owners = await ownerEntitiesForPaths(
    prisma,
    tenantId,
    projectId,
    allPaths
  )
  const ownerByPath = new Map<string, string>()
  for (const owner of owners) ownerByPath.set(owner.path, owner.entityId)
  for (const [runId, paths] of pathsByRun) {
    const entities = new Set<string>()
    for (const path of paths) {
      const entityId = ownerByPath.get(path)
      if (entityId) entities.add(entityId)
    }
    result.set(runId, entities)
  }
  return result
}

export function listFinalReports(tenantId: string, runIds: string[]) {
  if (runIds.length === 0) return Promise.resolve([])
  return prisma.executionReport.findMany({
    where: {
      tenantId,
      kind: 'implementation',
      status: 'final',
      execution: { runId: { in: runIds } },
    },
    select: {
      bodyMarkdown: true,
      finalizedAt: true,
      execution: { select: { runId: true, role: true } },
    },
    orderBy: { finalizedAt: { sort: 'desc', nulls: 'last' } },
    take: MAX_REPORTS,
  })
}

export async function listRunPages(
  tenantId: string,
  projectId: string,
  runIds: string[]
) {
  if (runIds.length === 0) return []
  const executions = await prisma.execution.findMany({
    where: { tenantId, runId: { in: runIds } },
    select: { id: true, runId: true },
    take: MAX_EXECUTIONS,
  })
  const runByExecution = new Map(executions.map((e) => [e.id, e.runId]))
  const revisions = await prisma.docsRevision.findMany({
    where: {
      tenantId,
      projectId,
      OR: [
        { runId: { in: runIds } },
        { executionId: { in: [...runByExecution.keys()] } },
      ],
    },
    select: {
      runId: true,
      executionId: true,
      createdAt: true,
      page: {
        select: {
          id: true,
          key: true,
          unitKey: true,
          title: true,
          createdAt: true,
        },
      },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: MAX_REVISIONS,
  })
  return revisions.flatMap((revision) => {
    const runId =
      revision.runId ??
      (revision.executionId ? runByExecution.get(revision.executionId) : null)
    return runId ? [{ runId, page: revision.page }] : []
  })
}

export function listRunDecisions(tenantId: string, runIds: string[]) {
  if (runIds.length === 0) return Promise.resolve([])
  return prisma.decision
    .findMany({
      where: { tenantId, runId: { in: runIds } },
      select: { id: true, number: true, title: true, runId: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: MAX_DECISIONS,
    })
    .then((decisions) =>
      decisions.map(({ number, ...decision }) => ({
        ...decision,
        displayId: number === null ? null : formatProjectDecisionNumber(number),
      }))
    )
}

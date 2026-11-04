import { formatEndReason } from '@876/projects/agent-end-reason'
import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { sessionInclude } from './agent-session.mapper.js'

// Include launcher-created workers and roots whose session metadata is absent.
// Session-enabled Runs are the boundary; a partial row set can invent roots.
const sessionRun = {
  executions: { some: { sessionTitle: { not: null } } },
} satisfies Prisma.RunWhereInput
const sessionExecution = {
  run: sessionRun,
  OR: [
    { sessionTitle: { not: null } },
    { startedAt: { not: null } },
    { parentExecutionId: { not: null } },
  ],
} satisfies Prisma.ExecutionWhereInput

export const transaction = <T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>
) => prisma.$transaction(work, { maxWait: 10_000, timeout: 15_000 })

/** Caller holds the Run and execution locks, shared with launcher writes. */
export async function replaceTaskWorkers(
  tx: Prisma.TransactionClient,
  tenantId: string,
  runId: string,
  parentId: string,
  taskId: string,
  ids: string[],
  timestamp: bigint
) {
  const unique = [...new Set(ids)]
  const workers = await tx.execution.findMany({
    where: {
      tenantId,
      runId,
      parentExecutionId: parentId,
      id: { in: unique },
      OR: [{ taskId: null }, { taskId }],
    },
    select: { id: true },
  })
  if (workers.length !== unique.length) return false
  await tx.execution.updateMany({
    where: {
      tenantId,
      runId,
      parentExecutionId: parentId,
      taskId,
      id: { notIn: unique },
    },
    data: { taskId: null, updatedAt: timestamp },
  })
  await tx.execution.updateMany({
    where: { tenantId, runId, parentExecutionId: parentId, id: { in: unique } },
    data: { taskId, updatedAt: timestamp },
  })
  return true
}
export const listRun = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  runId: string
) =>
  tx.execution.findMany({
    where: { tenantId, runId, run: sessionRun },
    include: sessionInclude,
  })
export const retrieve = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string
) =>
  tx.execution.findFirst({
    where: { tenantId, id, ...sessionExecution },
    include: sessionInclude,
  })
export const list = (tx: Prisma.TransactionClient, tenantId: string) =>
  tx.execution.findMany({
    where: { tenantId, ...sessionExecution },
    include: sessionInclude,
  })
export const reports = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: string[]
) =>
  tx.executionReport.findMany({
    where: { tenantId, executionId: { in: executionIds } },
    orderBy: [{ submittedAt: 'desc' }, { sequence: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      executionId: true,
      status: true,
      result: true,
      title: true,
      summary: true,
      submittedAt: true,
    },
  })

export const accessRequests = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: string[]
) =>
  tx.delegationAccessRequest.findMany({
    where: {
      tenantId,
      OR: [
        { executionId: { in: executionIds } },
        { parentExecutionId: { in: executionIds } },
      ],
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 500,
    select: {
      id: true,
      executionId: true,
      parentExecutionId: true,
      issueId: true,
      capability: true,
      reason: true,
      status: true,
    },
  })

/** Lazy reconciliation: database predicates protect concurrent fresh activity. */
export async function reconcile(
  tx: Prisma.TransactionClient,
  tenantId: string,
  timestamp: bigint
) {
  const open = {
    tenantId,
    run: sessionRun,
    finishedAt: null,
    sessionOutcome: null,
    status: 'running',
  }
  const cutoff = timestamp - 60n * 60n
  const supervising = await tx.runDispatchSupervisor.findMany({
    where: { tenantId, expiresAt: { gt: timestamp } },
    select: { parentExecutionId: true },
  })
  const supervisorIds = supervising.map((lease) => lease.parentExecutionId)
  await tx.execution.updateMany({
    where: {
      ...open,
      id: { notIn: supervisorIds },
      OR: [
        { lastServerActivityAt: { lte: cutoff } },
        { lastServerActivityAt: null, startedAt: { lte: cutoff } },
        {
          lastServerActivityAt: null,
          startedAt: null,
          createdAt: { lte: cutoff },
        },
      ],
    },
    data: {
      status: 'cancelled',
      sessionOutcome: 'cancelled',
      finishedAt: timestamp,
      updatedAt: timestamp,
      reportSummary: 'Auto-ended after one hour without server activity.',
      terminationReason: formatEndReason(
        'auto-ended',
        'No server activity for one hour.'
      ),
    },
  })
  await tx.execution.updateMany({
    where: {
      ...open,
      run: {
        ...sessionRun,
        issue: {
          OR: [
            { completedAt: { not: null } },
            { canceledAt: { not: null } },
            { archivedAt: { not: null } },
            { deletedAt: { not: null } },
          ],
        },
      },
    },
    data: {
      status: 'cancelled',
      sessionOutcome: 'cancelled',
      finishedAt: timestamp,
      updatedAt: timestamp,
      reportSummary: 'Ended because the issue is closed.',
      terminationReason: formatEndReason('auto-ended', 'The issue was closed.'),
    },
  })
}
export async function touch(tenantId: string, id: string) {
  await prisma.execution.updateMany({
    where: {
      tenantId,
      id,
      run: sessionRun,
      finishedAt: null,
      status: 'running',
    },
    data: { lastServerActivityAt: BigInt(Math.floor(Date.now() / 1000)) },
  })
}

export async function startLookups(
  tenantId: string,
  input: {
    projectId?: string
    projectKey?: string
    goalId?: string
    issueKey?: string
  }
) {
  const project = await prisma.project.findFirst({
    where: {
      tenantId,
      ...(input.projectId
        ? { id: input.projectId }
        : { key: input.projectKey }),
    },
    select: { id: true },
  })
  if (!project)
    return { project: null, goal: null, issue: null, state: null, type: null }
  const [goal, issue, state, type] = await Promise.all([
    input.goalId
      ? prisma.goal.findFirst({
          where: { tenantId, projectId: project.id, id: input.goalId },
          select: { id: true },
        })
      : null,
    input.issueKey
      ? prisma.issue.findFirst({
          where: {
            tenantId,
            projectId: project.id,
            identifier: input.issueKey,
            deletedAt: null,
          },
          select: { id: true },
        })
      : null,
    prisma.workflowState.findFirst({
      where: { tenantId, archivedAt: null, isDefault: true },
      orderBy: { position: 'asc' },
      select: { id: true, key: true },
    }),
    prisma.workItemType.findFirst({
      where: { tenantId, archivedAt: null, isDefault: true },
      select: { id: true, key: true },
    }),
  ])
  return { project, goal, issue, state, type }
}

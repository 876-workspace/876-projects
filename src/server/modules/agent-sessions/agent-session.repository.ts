import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { sessionInclude } from './agent-session.mapper.js'

export const transaction = <T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>
) => prisma.$transaction(work, { maxWait: 10_000, timeout: 15_000 })
export const listRun = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  runId: string
) =>
  tx.execution.findMany({
    where: { tenantId, runId, sessionTitle: { not: null } },
    include: sessionInclude,
  })
export const retrieve = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string
) =>
  tx.execution.findFirst({
    where: { tenantId, id, sessionTitle: { not: null } },
    include: sessionInclude,
  })
export const list = (tx: Prisma.TransactionClient, tenantId: string) =>
  tx.execution.findMany({
    where: { tenantId, sessionTitle: { not: null } },
    include: sessionInclude,
  })
export const reports = (
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: string[]
) =>
  tx.executionReport.findMany({
    where: { tenantId, executionId: { in: executionIds } },
    orderBy: [
      { submittedAt: 'desc' },
      { sequence: 'desc' },
      { id: 'desc' },
    ],
    select: {
      id: true,
      executionId: true,
      status: true,
      result: true,
      title: true,
      submittedAt: true,
    },
  })
export async function touch(tenantId: string, id: string) {
  await prisma.execution.updateMany({
    where: {
      tenantId,
      id,
      sessionTitle: { not: null },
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

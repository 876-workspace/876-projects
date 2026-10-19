import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { deliveryEventData } from './delivery.event-repository.js'
import type { RunRow } from './delivery.serializers.js'

/** Exact durable bindings only; ambiguity is resolved before any mutation. */
export async function findResumeRuns(
  tenantId: string,
  selector: {
    sessionIds?: string[]
    sourceRef?: string
    projectIds?: string[]
    workingBranch?: string
    userIds?: string[]
  }
): Promise<RunRow[]> {
  const rows = await prisma.run.findMany({
    where: {
      tenantId,
      status: { notIn: ['completed', 'canceled', 'failed'] },
      ...(selector.sourceRef ? { sourceRef: selector.sourceRef } : {}),
      ...(selector.sessionIds
        ? {
            executions: {
              some: { harnessSessionId: { in: selector.sessionIds } },
            },
          }
        : {}),
      ...(selector.projectIds
        ? { projectId: { in: selector.projectIds } }
        : {}),
      ...(selector.workingBranch
        ? { workingBranch: selector.workingBranch }
        : {}),
      ...(selector.userIds
        ? { createdByUserId: { in: selector.userIds } }
        : {}),
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: 101,
  })
  return rows as RunRow[]
}

export async function resumeRepositoryProjects(
  tenantId: string,
  repositoryId: string
) {
  const rows = await prisma.projectRepository.findMany({
    where: { tenantId, repositoryId },
    select: { projectId: true },
  })
  return rows.map((row) => row.projectId)
}

export async function resumeExecutionLineage(
  tenantId: string,
  run: RunRow,
  executionId: string,
  predecessorId?: string
) {
  const id = `devt_resume_${executionId}`
  if (predecessorId) {
    const timestamp = BigInt(Math.floor(Date.now() / 1000))
    const event = deliveryEventData(
      tenantId,
      run.projectId,
      run.issueId,
      run.id,
      id,
      {
        subjectType: 'execution',
        subjectId: executionId,
        executionId,
        eventType: 'execution.continued',
        actorType: 'execution',
        actorExecutionId: executionId,
        metadata: { predecessorExecutionId: predecessorId },
        occurredAt: timestamp,
      }
    )
    await prisma.deliveryEvent.upsert({
      where: { id },
      update: {},
      create: { ...event, metadata: event.metadata ?? Prisma.DbNull },
    })
  }
  const event = await prisma.deliveryEvent.findFirst({
    where: { id, tenantId, runId: run.id, executionId },
    select: { metadata: true },
  })
  const metadata = event?.metadata
  return metadata &&
    typeof metadata === 'object' &&
    !Array.isArray(metadata) &&
    typeof metadata.predecessorExecutionId === 'string'
    ? metadata.predecessorExecutionId
    : null
}

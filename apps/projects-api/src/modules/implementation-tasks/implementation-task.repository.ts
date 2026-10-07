import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

export type TaskRow = {
  id: string
  tenantId: string
  projectId: string
  issueId: string
  planPageId: string | null
  phaseKey: string | null
  parentTaskId: string | null
  key: string | null
  title: string
  description: string
  status: string
  position: number
  priority: string
  origin: string
  sourceRef: string | null
  createdByUserId: string | null
  createdByExecutionId: string | null
  assignedExecutionId: string | null
  blockingReason: string | null
  startedAt: bigint | null
  completedAt: bigint | null
  canceledAt: bigint | null
  revision: number
  createdAt: bigint
  updatedAt: bigint
  runAttempt?: TaskAttemptRow | null
}

export type TaskAttemptRow = {
  id: string
  tenantId: string
  taskId: string
  runId: string
  executionId: string | null
  status: string
  startedAt: bigint | null
  completedAt: bigint | null
  failureReason: string | null
  createdAt: bigint
  updatedAt: bigint
}

export async function listByIssue(
  tenantId: string,
  issueId: string,
  runId?: string
): Promise<TaskRow[]> {
  const rows = await prisma.implementationTask.findMany({
    where: { tenantId, issueId },
    include: runId
      ? {
          attempts: {
            where: { tenantId, runId },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 1,
          },
        }
      : undefined,
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows.map((row) => ({
    ...row,
    runAttempt: (row as { attempts?: TaskAttemptRow[] }).attempts?.[0] ?? null,
  })) as TaskRow[]
}

export async function retrieveTask(
  tenantId: string,
  id: string,
  runId?: string
): Promise<TaskRow | null> {
  const row = await prisma.implementationTask.findFirst({
    where: { tenantId, id },
    include: runId
      ? {
          attempts: {
            where: { tenantId, runId },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: 1,
          },
        }
      : undefined,
  })
  if (!row) return null
  return {
    ...row,
    runAttempt: (row as { attempts?: TaskAttemptRow[] }).attempts?.[0] ?? null,
  } as TaskRow
}

export async function retrieveByKey(
  tenantId: string,
  issueId: string,
  key: string
): Promise<TaskRow | null> {
  return prisma.implementationTask.findFirst({
    where: { tenantId, issueId, key },
  }) as Promise<TaskRow | null>
}

export async function retrieveBySourceRef(
  tenantId: string,
  sourceRef: string
): Promise<TaskRow | null> {
  return prisma.implementationTask.findFirst({
    where: { tenantId, sourceRef },
  }) as Promise<TaskRow | null>
}

export async function createTask(params: {
  id: string
  tenantId: string
  projectId: string
  issueId: string
  planPageId: string | null
  phaseKey: string | null
  parentTaskId: string | null
  key: string | null
  title: string
  description: string
  status: string
  position: number
  priority: string
  origin: string
  sourceRef: string | null
  createdByUserId: string | null
  createdByExecutionId: string | null
  assignedExecutionId: string | null
  blockingReason: string | null
  startedAt: bigint | null
  completedAt: bigint | null
  canceledAt: bigint | null
  revision: number
  createdAt: bigint
  updatedAt: bigint
  runId?: string | null
  executionId?: string | null
}): Promise<TaskRow> {
  const { runId, executionId, ...task } = params
  return prisma.$transaction(async (tx) => {
    const row = await tx.implementationTask.create({ data: task })
    if (runId) {
      await tx.implementationTaskAttempt.create({
        data: {
          id: `${params.id}_attempt_1`,
          tenantId: params.tenantId,
          taskId: params.id,
          runId,
          sourceRef: `${params.id}:${runId}`,
          executionId: executionId ?? null,
          status: params.status,
          startedAt: params.startedAt,
          completedAt: params.completedAt,
          failureReason: null,
          createdAt: params.createdAt,
          updatedAt: params.updatedAt,
        },
      })
    }
    return row as TaskRow
  })
}

export async function updateTask(
  tenantId: string,
  id: string,
  params: Partial<{
    planPageId: string | null
    phaseKey: string | null
    parentTaskId: string | null
    key: string | null
    title: string
    description: string
    status: string
    position: number
    priority: string
    sourceRef: string | null
    createdByUserId: string | null
    createdByExecutionId: string | null
    assignedExecutionId: string | null
    blockingReason: string | null
    startedAt: bigint | null
    completedAt: bigint | null
    canceledAt: bigint | null
  }> & { revision: number; updatedAt: bigint }
): Promise<TaskRow> {
  return prisma.implementationTask.update({
    where: { tenantId, id },
    data: params,
  }) as Promise<TaskRow>
}

export async function createOrUpdateAttempt(params: {
  id: string
  tenantId: string
  taskId: string
  runId: string
  executionId: string | null
  status: string
  startedAt: bigint | null
  completedAt: bigint | null
  failureReason: string | null
  createdAt: bigint
  updatedAt: bigint
}): Promise<TaskAttemptRow> {
  const row = await prisma.implementationTaskAttempt.upsert({
    where: {
      tenantId_sourceRef: { tenantId: params.tenantId, sourceRef: params.id },
    },
    create: { ...params, sourceRef: params.id },
    update: {
      executionId: params.executionId,
      status: params.status,
      startedAt: params.startedAt,
      completedAt: params.completedAt,
      failureReason: params.failureReason,
      updatedAt: params.updatedAt,
    },
  })
  return row as TaskAttemptRow
}

export async function listAttempts(
  tenantId: string,
  taskId: string
): Promise<TaskAttemptRow[]> {
  const rows = await prisma.implementationTaskAttempt.findMany({
    where: { tenantId, taskId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows as TaskAttemptRow[]
}

export type NativeTaskSnapshotRow = {
  id: string
  externalTaskId: string
  title: string
  status: string
  parentExternalTaskId: string | null
  position: number
  metadata: Record<string, unknown> | null
}

export async function applyNativeTaskSnapshot(params: {
  stateId: string
  tenantId: string
  projectId: string
  issueId: string
  runId: string
  sessionId: string
  provider: string
  listId: string
  revision: number | null
  snapshotHash: string
  authoritative: boolean
  rows: NativeTaskSnapshotRow[]
  timestamp: bigint
}): Promise<
  | { stale: true; revision: number }
  | { conflict: true }
  | { immutable: true }
  | {
      stale: false
      revision: number
      created: string[]
      updated: string[]
      unchanged: string[]
      removed: string[]
    }
> {
  return prisma.$transaction(async (tx) => {
    const runRows = await tx.$queryRaw<{ status: string }[]>(Prisma.sql`
      SELECT status FROM projects_implementation_runs
      WHERE tenant_id = ${params.tenantId} AND id = ${params.runId}
      FOR UPDATE
    `)
    if (
      runRows.length === 0 ||
      ['completed', 'failed', 'canceled'].includes(runRows[0].status)
    )
      return { immutable: true as const }
    await tx.$queryRaw(Prisma.sql`
      SELECT id FROM projects_harness_sessions
      WHERE tenant_id = ${params.tenantId} AND id = ${params.sessionId}
      FOR UPDATE
    `)
    const key = {
      harnessSessionId_provider_externalListId: {
        harnessSessionId: params.sessionId,
        provider: params.provider,
        externalListId: params.listId,
      },
    }
    const previous = await tx.implementationTaskSyncState.findUnique({
      where: key,
    })
    if (previous) {
      await tx.$queryRaw(Prisma.sql`
        SELECT id FROM projects_implementation_task_sync_states
        WHERE id = ${previous.id} FOR UPDATE
      `)
    }
    const locked = previous
      ? await tx.implementationTaskSyncState.findUnique({ where: key })
      : null
    const identical =
      locked !== null &&
      params.snapshotHash === locked.snapshotHash &&
      (params.revision === null || params.revision === locked.revision)
    if (
      locked &&
      (params.revision !== null
        ? params.revision < locked.revision ||
          (params.revision === locked.revision &&
            params.snapshotHash !== locked.snapshotHash)
        : !identical)
    )
      return { stale: true as const, revision: locked.revision }

    const links = await tx.implementationTaskSyncLink.findMany({
      where: {
        tenantId: params.tenantId,
        harnessSessionId: params.sessionId,
        provider: params.provider,
        externalListId: params.listId,
      },
      include: { task: true },
    })
    const byExternalId = new Map(
      links.map((link) => [link.externalTaskId, link])
    )
    if (links.some((link) => link.task.issueId !== params.issueId))
      return { conflict: true as const }
    const idByExternalId = new Map<string, string>()
    const taskByExternalId = new Map<string, TaskRow>()
    for (const row of params.rows) {
      idByExternalId.set(
        row.externalTaskId,
        byExternalId.get(row.externalTaskId)?.task.id ?? row.id
      )
    }
    const created: string[] = []
    const updated: string[] = []
    const unchanged: string[] = []
    const removed: string[] = []
    const seen = new Set(params.rows.map((row) => row.externalTaskId))
    for (const row of params.rows) {
      const link = byExternalId.get(row.externalTaskId)
      if (!link) {
        const task = await tx.implementationTask.create({
          data: {
            id: row.id,
            tenantId: params.tenantId,
            projectId: params.projectId,
            issueId: params.issueId,
            key: null,
            title: row.title,
            description: '',
            status: row.status,
            position: row.position,
            priority: 'none',
            origin: 'harness',
            sourceRef: null,
            revision: 1,
            createdAt: params.timestamp,
            updatedAt: params.timestamp,
          },
        })
        taskByExternalId.set(row.externalTaskId, task as TaskRow)
        await tx.implementationTaskSyncLink.create({
          data: {
            id: `${row.id}_sync`,
            tenantId: params.tenantId,
            taskId: task.id,
            harnessSessionId: params.sessionId,
            provider: params.provider,
            externalListId: params.listId,
            externalTaskId: row.externalTaskId,
            lastExternalRevision: params.revision,
            lastSyncedAt: params.timestamp,
            metadata:
              row.metadata === null
                ? Prisma.DbNull
                : (row.metadata as Prisma.InputJsonValue),
          },
        })
        created.push(task.id)
      } else {
        const task = link.task
        taskByExternalId.set(row.externalTaskId, task as TaskRow)
        const differs =
          task.title !== row.title ||
          task.status !== row.status ||
          task.position !== row.position
        if (differs) {
          const statusTimes = {
            ...(row.status === 'in-progress' && task.startedAt === null
              ? { startedAt: params.timestamp }
              : {}),
            ...(row.status === 'completed'
              ? { completedAt: task.completedAt ?? params.timestamp }
              : { completedAt: null }),
            ...(row.status === 'canceled'
              ? { canceledAt: task.canceledAt ?? params.timestamp }
              : { canceledAt: null }),
          }
          await tx.implementationTask.update({
            where: { id: task.id },
            data: {
              title: row.title,
              status: row.status,
              position: row.position,
              ...statusTimes,
              revision: { increment: 1 },
              updatedAt: params.timestamp,
            },
          })
          updated.push(task.id)
        } else unchanged.push(task.id)
        await tx.implementationTaskSyncLink.update({
          where: { id: link.id },
          data: {
            lastExternalRevision: params.revision,
            lastSyncedAt: params.timestamp,
            metadata:
              row.metadata === null
                ? { stale: false }
                : ({ ...row.metadata, stale: false } as Prisma.InputJsonValue),
          },
        })
      }
    }
    for (const row of params.rows) {
      const taskId = idByExternalId.get(row.externalTaskId)
      const parentTaskId = row.parentExternalTaskId
        ? (idByExternalId.get(row.parentExternalTaskId) ?? null)
        : null
      const task = taskByExternalId.get(row.externalTaskId)
      if (!taskId || !task || task.parentTaskId === parentTaskId) continue
      const alreadyChanged =
        created.includes(taskId) || updated.includes(taskId)
      await tx.implementationTask.update({
        where: { id: taskId },
        data: {
          parentTaskId,
          ...(!alreadyChanged ? { revision: { increment: 1 } } : {}),
          updatedAt: params.timestamp,
        },
      })
      if (!alreadyChanged) updated.push(taskId)
    }
    if (params.authoritative) {
      for (const link of links) {
        if (seen.has(link.externalTaskId)) continue
        if (link.task.status !== 'canceled') {
          await tx.implementationTask.update({
            where: { id: link.task.id },
            data: {
              status: 'canceled',
              canceledAt: params.timestamp,
              revision: { increment: 1 },
              updatedAt: params.timestamp,
            },
          })
        }
        const priorMetadata =
          link.metadata && typeof link.metadata === 'object'
            ? (link.metadata as Record<string, unknown>)
            : {}
        await tx.implementationTaskSyncLink.update({
          where: { id: link.id },
          data: {
            lastExternalRevision: params.revision,
            lastSyncedAt: params.timestamp,
            metadata: { ...priorMetadata, stale: true },
          },
        })
        if (priorMetadata.stale === true) continue
        removed.push(link.task.id)
      }
    }
    const nextRevision = identical
      ? locked.revision
      : (params.revision ?? (locked?.revision ?? 0) + 1)
    await tx.implementationTaskSyncState.upsert({
      where: key,
      create: {
        id: params.stateId,
        tenantId: params.tenantId,
        harnessSessionId: params.sessionId,
        provider: params.provider,
        externalListId: params.listId,
        runId: params.runId,
        revision: nextRevision,
        snapshotHash: params.snapshotHash,
        lastSyncedAt: params.timestamp,
      },
      update: {
        runId: params.runId,
        revision: nextRevision,
        snapshotHash: params.snapshotHash,
        lastSyncedAt: params.timestamp,
      },
    })
    return {
      stale: false as const,
      revision: nextRevision,
      created,
      updated,
      unchanged,
      removed,
    }
  })
}

import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  writeTaskAttempt,
  writeNativeTaskAttempts,
  lockMutableTaskRun,
  type AttemptWrite,
} from './run-task.attempt.repository.js'
import { taskLifecycleTimestamps } from './run-task.lifecycle.js'

export type TaskRow = {
  nativeRemoved?: boolean
  content?: string | null
  activeForm?: string | null
  taskClass?: string | null
  id: string
  tenantId: string
  projectId: string
  issueId: string
  planId: string | null
  milestoneKey: string | null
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
  attemptNumber?: number
  sourceRef?: string | null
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
  const rows = await prisma.runTask.findMany({
    where: { tenantId, issueId },
    include: {
      syncLinks: { select: { metadata: true } },
      ...(runId
        ? {
            attempts: {
              where: { tenantId, runId },
              orderBy: [{ attemptNumber: 'desc' }],
              take: 1,
            },
          }
        : {}),
    },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  })
  return rows.map((row) => ({
    ...row,
    ...(row.origin === 'harness' &&
    row.syncLinks.length > 0 &&
    row.syncLinks.every(
      (link) =>
        link.metadata &&
        typeof link.metadata === 'object' &&
        !Array.isArray(link.metadata) &&
        link.metadata.stale === true
    )
      ? { nativeRemoved: true }
      : {}),
    runAttempt: (row as { attempts?: TaskAttemptRow[] }).attempts?.[0] ?? null,
  })) as TaskRow[]
}

export async function retrieveTask(
  tenantId: string,
  id: string,
  runId?: string
): Promise<TaskRow | null> {
  const row = await prisma.runTask.findFirst({
    where: { tenantId, id },
    include: runId
      ? {
          attempts: {
            where: { tenantId, runId },
            orderBy: [{ attemptNumber: 'desc' }],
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
  return prisma.runTask.findFirst({
    where: { tenantId, issueId, key },
  }) as Promise<TaskRow | null>
}

export async function retrieveBySourceRef(
  tenantId: string,
  sourceRef: string
): Promise<TaskRow | null> {
  return prisma.runTask.findFirst({
    where: { tenantId, sourceRef },
  }) as Promise<TaskRow | null>
}

export async function createTask(
  params: {
    content?: string | null
    activeForm?: string | null
    taskClass?: string | null
    id: string
    tenantId: string
    projectId: string
    issueId: string
    planId: string | null
    milestoneKey: string | null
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
  },
  transaction?: Prisma.TransactionClient
): Promise<TaskRow | null> {
  const { runId, executionId, ...task } = params
  const write = async (tx: Prisma.TransactionClient) => {
    if (runId && !(await lockMutableTaskRun(tx, params.tenantId, runId)))
      return null
    const row = await tx.runTask.create({ data: task })
    let runAttempt = null
    if (runId) {
      runAttempt = await writeTaskAttempt(tx, {
        tenantId: params.tenantId,
        taskId: params.id,
        runId,
        executionId: executionId ?? null,
        status: params.status,
        startedAt: params.startedAt,
        completedAt: params.completedAt,
        failureReason: null,
        updatedAt: params.updatedAt,
      })
    }
    return { ...row, runAttempt } as TaskRow
  }
  return transaction ? write(transaction) : prisma.$transaction(write)
}

export async function updateTask(
  tenantId: string,
  id: string,
  params: Partial<{
    content: string | null
    activeForm: string | null
    taskClass: string | null
    planId: string | null
    milestoneKey: string | null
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
  }> & { revision: number; updatedAt: bigint },
  attempt?: AttemptWrite
): Promise<TaskRow | null> {
  return prisma.$transaction(async (tx) => {
    if (attempt && !(await lockMutableTaskRun(tx, tenantId, attempt.runId)))
      return null
    if (attempt?.sourceRef) {
      const prior = await tx.runTaskAttempt.findFirst({
        where: {
          tenantId,
          taskId: id,
          runId: attempt.runId,
          sourceRef: attempt.sourceRef,
        },
      })
      if (prior) {
        const task = await tx.runTask.findFirst({
          where: { tenantId, id },
        })
        return task ? ({ ...task, runAttempt: prior } as TaskRow) : null
      }
    }
    const row = await tx.runTask.update({
      where: { tenantId, id },
      data: params,
    })
    const runAttempt = attempt ? await writeTaskAttempt(tx, attempt) : null
    return { ...row, runAttempt } as TaskRow
  })
}

export async function listAttempts(
  tenantId: string,
  taskId: string
): Promise<TaskAttemptRow[]> {
  const rows = await prisma.runTaskAttempt.findMany({
    where: { tenantId, taskId },
    orderBy: [{ run: { number: 'asc' } }, { attemptNumber: 'asc' }],
  })
  return rows as TaskAttemptRow[]
}

export type TaskAttemptWithTaskRow = TaskAttemptRow & { task: TaskRow }

export async function listAttemptsByRun(
  tenantId: string,
  runId: string
): Promise<TaskAttemptWithTaskRow[]> {
  const rows = await prisma.runTaskAttempt.findMany({
    where: { tenantId, runId },
    include: { task: true },
    orderBy: [{ task: { position: 'asc' } }, { attemptNumber: 'asc' }],
  })
  return rows as TaskAttemptWithTaskRow[]
}

export type NativeTaskSnapshotRow = {
  content?: string | null
  activeForm?: string | null
  taskClass?: string | null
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
  harnessKey: string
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
  return prisma.$transaction(
    async (tx) => {
      const runRows = await tx.$queryRaw<{ status: string }[]>(Prisma.sql`
      SELECT status FROM projects_runs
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
        harnessSessionId_harnessKey_externalListId: {
          harnessSessionId: params.sessionId,
          harnessKey: params.harnessKey,
          externalListId: params.listId,
        },
      }
      const previous = await tx.runTaskSyncState.findUnique({
        where: key,
      })
      if (previous) {
        await tx.$queryRaw(Prisma.sql`
        SELECT id FROM projects_run_task_sync_states
        WHERE id = ${previous.id} FOR UPDATE
      `)
      }
      const locked = previous
        ? await tx.runTaskSyncState.findUnique({ where: key })
        : null
      const identical =
        locked !== null &&
        params.snapshotHash === locked.snapshotHash &&
        (params.revision === null || params.revision === locked.revision)
      if (
        locked &&
        params.revision !== null &&
        (params.revision < locked.revision ||
          (params.revision === locked.revision &&
            params.snapshotHash !== locked.snapshotHash))
      )
        return { stale: true as const, revision: locked.revision }

      const links = await tx.runTaskSyncLink.findMany({
        where: {
          tenantId: params.tenantId,
          harnessSessionId: params.sessionId,
          harnessKey: params.harnessKey,
          externalListId: params.listId,
        },
        include: { task: true },
      })
      const byExternalId = new Map(
        links.map((link) => [link.externalTaskId, link])
      )
      if (links.some((link) => link.task.issueId !== params.issueId))
        return { conflict: true as const }
      if (
        locked &&
        locked.runId === params.runId &&
        locked.snapshotHash === params.snapshotHash
      ) {
        // Advance the ordering fence without changing any activity or sync clocks.
        const revision = params.revision ?? locked.revision
        if (revision > locked.revision)
          await tx.runTaskSyncState.update({
            where: { id: locked.id },
            data: { revision },
          })
        return {
          stale: false as const,
          revision,
          created: [],
          updated: [],
          removed: [],
          unchanged: params.rows.flatMap((row) => {
            const link = byExternalId.get(row.externalTaskId)
            return link ? [link.task.id] : []
          }),
        }
      }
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
      const newRows = params.rows.filter(
        (row) => !byExternalId.has(row.externalTaskId)
      )
      if (newRows.length) {
        await tx.runTask.createMany({
          data: newRows.map((row) => ({
            id: row.id,
            tenantId: params.tenantId,
            projectId: params.projectId,
            issueId: params.issueId,
            title: row.title,
            content: row.content ?? null,
            activeForm: row.activeForm ?? null,
            taskClass: row.taskClass ?? null,
            status: row.status,
            position: row.position,
            origin: 'harness',
            ...taskLifecycleTimestamps(
              row.status,
              { startedAt: null, completedAt: null, canceledAt: null },
              params.timestamp
            ),
            createdAt: params.timestamp,
            updatedAt: params.timestamp,
          })),
        })
        await tx.runTaskSyncLink.createMany({
          data: newRows.map((row) => ({
            id: `${row.id}_sync`,
            tenantId: params.tenantId,
            taskId: row.id,
            harnessSessionId: params.sessionId,
            harnessKey: params.harnessKey,
            externalListId: params.listId,
            externalTaskId: row.externalTaskId,
            lastExternalRevision: params.revision,
            lastSyncedAt: params.timestamp,
            metadata:
              row.metadata === null
                ? Prisma.DbNull
                : (row.metadata as Prisma.InputJsonValue),
          })),
        })
      }
      const newTasks = new Map(
        (newRows.length
          ? await tx.runTask.findMany({
              where: {
                tenantId: params.tenantId,
                id: { in: newRows.map((row) => row.id) },
              },
            })
          : []
        ).map((row) => [row.id, row])
      )
      for (const row of params.rows) {
        const link = byExternalId.get(row.externalTaskId)
        if (!link) {
          const task = newTasks.get(row.id)
          if (!task)
            throw new Error('Native task batch did not persist a task.')
          taskByExternalId.set(row.externalTaskId, task as TaskRow)
          created.push(task.id)
        } else {
          const task = link.task
          taskByExternalId.set(row.externalTaskId, task as TaskRow)
          const differs =
            task.origin === 'harness' &&
            (task.title !== row.title ||
              task.content !== (row.content ?? null) ||
              task.activeForm !== (row.activeForm ?? null) ||
              task.taskClass !== (row.taskClass ?? null) ||
              task.status !== row.status ||
              task.position !== row.position)
          if (differs) {
            const statusTimes = taskLifecycleTimestamps(
              row.status,
              task,
              params.timestamp
            )
            await tx.runTask.update({
              where: { id: task.id },
              data: {
                title: row.title,
                content: row.content ?? null,
                activeForm: row.activeForm ?? null,
                taskClass: row.taskClass ?? null,
                status: row.status,
                position: row.position,
                ...statusTimes,
                revision: { increment: 1 },
                updatedAt: params.timestamp,
              },
            })
            updated.push(task.id)
          } else unchanged.push(task.id)
          await tx.runTaskSyncLink.update({
            where: { id: link.id },
            data: {
              lastExternalRevision: params.revision,
              lastSyncedAt: params.timestamp,
              metadata:
                row.metadata === null
                  ? { stale: false }
                  : ({
                      ...row.metadata,
                      stale: false,
                    } as Prisma.InputJsonValue),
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
        if (
          !taskId ||
          !task ||
          task.origin !== 'harness' ||
          task.parentTaskId === parentTaskId
        )
          continue
        const alreadyChanged =
          created.includes(taskId) || updated.includes(taskId)
        await tx.runTask.update({
          where: { id: taskId },
          data: {
            parentTaskId,
            ...(!alreadyChanged ? { revision: { increment: 1 } } : {}),
            updatedAt: params.timestamp,
          },
        })
        if (!alreadyChanged) updated.push(taskId)
      }
      await writeNativeTaskAttempts(
        tx,
        params.rows.map((row) => ({
          tenantId: params.tenantId,
          taskId: idByExternalId.get(row.externalTaskId)!,
          runId: params.runId,
          executionId: null,
          status: row.status,
          startedAt: ['in-progress', 'completed'].includes(row.status)
            ? params.timestamp
            : null,
          completedAt: null,
          failureReason: null,
          updatedAt: params.timestamp,
        }))
      )
      await tx.harnessSession.updateMany({
        where: {
          tenantId: params.tenantId,
          id: params.sessionId,
          status: 'active',
        },
        data: { lastSeenAt: params.timestamp, updatedAt: params.timestamp },
      })
      await tx.execution.updateMany({
        where: {
          tenantId: params.tenantId,
          harnessSessionId: params.sessionId,
          status: 'running',
        },
        data: { updatedAt: params.timestamp },
      })
      if (params.authoritative) {
        for (const link of links) {
          if (seen.has(link.externalTaskId)) continue
          const otherLinks = await tx.runTaskSyncLink.findMany({
            where: {
              tenantId: params.tenantId,
              taskId: link.task.id,
              id: { not: link.id },
            },
            select: { metadata: true },
          })
          const hasOtherSource = otherLinks.some(
            (other) =>
              !(
                other.metadata &&
                typeof other.metadata === 'object' &&
                !Array.isArray(other.metadata) &&
                other.metadata.stale === true
              )
          )
          const otherAttempts = await tx.runTaskAttempt.count({
            where: {
              tenantId: params.tenantId,
              taskId: link.task.id,
              runId: { not: params.runId },
              status: { in: ['pending', 'in-progress', 'blocked'] },
            },
          })
          if (!hasOtherSource)
            await writeTaskAttempt(tx, {
              tenantId: params.tenantId,
              taskId: link.task.id,
              runId: params.runId,
              executionId: null,
              status: 'canceled',
              startedAt: null,
              completedAt: params.timestamp,
              failureReason: null,
              updatedAt: params.timestamp,
            })
          if (
            link.task.origin === 'harness' &&
            !hasOtherSource &&
            otherAttempts === 0 &&
            link.task.status !== 'canceled'
          ) {
            await tx.runTask.update({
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
          await tx.runTaskSyncLink.update({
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
      await tx.runTaskSyncState.upsert({
        where: key,
        create: {
          id: params.stateId,
          tenantId: params.tenantId,
          harnessSessionId: params.sessionId,
          harnessKey: params.harnessKey,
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
    },
    { timeout: 30000 }
  )
}

import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  writeTaskAttempt,
  lockMutableTaskRun,
  type AttemptWrite,
} from './run-task.attempt.repository.js'

export type TaskRow = {
  workerExecutions?: {
    id: string
    assignedIssueId: string | null
    status: string
    sessionStage: string | null
    stepId: string | null
    briefId: string | null
  }[]
  content?: string | null
  activeForm?: string | null
  taskClass?: string | null
  id: string
  tenantId: string
  projectId: string
  issueId: string
  planId: string | null
  goalKey: string | null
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

export function listRunPlanEvidence(
  tenantId: string,
  runIds: string[],
  db: Prisma.TransactionClient = prisma
) {
  return db.runTaskAttempt.findMany({
    where: { tenantId, runId: { in: runIds }, task: { tenantId } },
    select: { runId: true, taskId: true, createdAt: true },
  })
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
      workerExecutions: { where: { tenantId }, orderBy: { id: 'asc' } },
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
    include: {
      workerExecutions: { where: { tenantId }, orderBy: { id: 'asc' } },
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

// The caller holds the Run lock, so other task writes and session updates
// cannot activate another task for this execution concurrently.
async function clearOtherActiveTasks(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionId: string,
  taskId: string,
  updatedAt: bigint
) {
  const where = {
    tenantId,
    assignedExecutionId: executionId,
    id: { not: taskId },
    status: { in: ['in-progress', 'in_progress'] },
  }
  const others = await tx.runTask.findMany({ where, select: { id: true } })
  if (!others.length) return
  const ids = others.map((task) => task.id)
  await tx.runTask.updateMany({
    where,
    data: {
      status: 'pending',
      startedAt: null,
      updatedAt,
      revision: { increment: 1 },
    },
  })
  await tx.runTaskAttempt.updateMany({
    where: {
      tenantId,
      executionId,
      taskId: { in: ids },
      status: { in: ['in-progress', 'in_progress'] },
    },
    data: { status: 'pending', startedAt: null, updatedAt },
  })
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
    goalKey: string | null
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
    nativeKey?: string | null
    /**
     * An entry of a session's own list: stored as sent beside other active ones,
     * and into a closed Run while the session is still open. The caller holds
     * the Run lock.
     */
    sessionList?: boolean
  },
  transaction?: Prisma.TransactionClient
): Promise<TaskRow | null> {
  const { runId, executionId, sessionList, ...task } = params
  const write = async (tx: Prisma.TransactionClient) => {
    const assignedRun =
      !runId && task.assignedExecutionId
        ? await tx.execution.findFirst({
            where: { tenantId: task.tenantId, id: task.assignedExecutionId },
            select: { runId: true },
          })
        : null
    const lockRunId = runId ?? assignedRun?.runId
    if (
      !sessionList &&
      lockRunId &&
      !(await lockMutableTaskRun(tx, params.tenantId, lockRunId))
    )
      return null
    if (
      !sessionList &&
      lockRunId &&
      task.assignedExecutionId &&
      task.status === 'in-progress'
    )
      await clearOtherActiveTasks(
        tx,
        task.tenantId,
        task.assignedExecutionId,
        task.id,
        task.updatedAt
      )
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
    goalKey: string | null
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
    const current = !attempt
      ? await tx.runTask.findFirst({ where: { tenantId, id } })
      : null
    const assignedExecutionId =
      params.assignedExecutionId !== undefined
        ? params.assignedExecutionId
        : current?.assignedExecutionId
    const assignedRun =
      !attempt && assignedExecutionId
        ? await tx.execution.findFirst({
            where: { tenantId, id: assignedExecutionId },
            select: { runId: true },
          })
        : null
    const lockRunId = attempt?.runId ?? assignedRun?.runId
    if (lockRunId && !(await lockMutableTaskRun(tx, tenantId, lockRunId)))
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
    if (
      (attempt?.executionId ?? assignedExecutionId) &&
      (params.status === 'in-progress' ||
        (params.status === undefined &&
          params.assignedExecutionId !== undefined &&
          (attempt?.status ?? current?.status) === 'in-progress'))
    )
      await clearOtherActiveTasks(
        tx,
        tenantId,
        (attempt?.executionId ?? assignedExecutionId)!,
        id,
        params.updatedAt
      )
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
    include: {
      task: {
        include: {
          workerExecutions: { where: { tenantId }, orderBy: { id: 'asc' } },
        },
      },
    },
    orderBy: [{ task: { position: 'asc' } }, { attemptNumber: 'asc' }],
  })
  return rows as TaskAttemptWithTaskRow[]
}

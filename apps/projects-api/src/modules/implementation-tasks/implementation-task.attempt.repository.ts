import { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'

export type AttemptWrite = {
  tenantId: string
  taskId: string
  runId: string
  executionId: string | null
  status: string
  startedAt: bigint | null
  completedAt: bigint | null
  failureReason: string | null
  updatedAt: bigint
  retry?: boolean
  sourceRef?: string | null
}

const terminal = (status: string) =>
  ['completed', 'failed', 'canceled', 'skipped'].includes(status)

function attemptData(params: AttemptWrite, startedAt: bigint | null) {
  return {
    executionId: params.executionId,
    status: params.status,
    startedAt: startedAt ?? params.startedAt,
    completedAt: terminal(params.status)
      ? (params.completedAt ?? params.updatedAt)
      : null,
    failureReason: params.failureReason,
    updatedAt: params.updatedAt,
  }
}

export async function lockMutableTaskRun(
  tx: Prisma.TransactionClient,
  tenantId: string,
  runId: string
) {
  const rows = await tx.$queryRaw<{ status: string }[]>(
    Prisma.sql`SELECT status FROM projects_implementation_runs WHERE tenant_id = ${tenantId} AND id = ${runId} FOR UPDATE`
  )
  return (
    rows.length > 0 &&
    !['completed', 'canceled', 'failed'].includes(rows[0].status)
  )
}

// Callers hold the run lock before this task lock, serializing retries and
// native sync with completion, including the first attempt in a run.
export async function writeTaskAttempt(
  tx: Prisma.TransactionClient,
  params: AttemptWrite
) {
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM projects_implementation_tasks WHERE tenant_id = ${params.tenantId} AND id = ${params.taskId} FOR UPDATE`
  )
  const where = {
    tenantId: params.tenantId,
    taskId: params.taskId,
    runId: params.runId,
  }
  if (params.sourceRef) {
    const duplicate = await tx.implementationTaskAttempt.findFirst({
      where: { ...where, sourceRef: params.sourceRef },
    })
    if (duplicate) return duplicate
  }
  const current = await tx.implementationTaskAttempt.findFirst({
    where,
    orderBy: { attemptNumber: 'desc' },
  })
  const retry =
    params.retry ||
    (current && terminal(current.status) && !terminal(params.status))
  const data = attemptData(params, current?.startedAt ?? null)
  if (current && !retry) {
    // A terminal result is immutable. Repeat delivery is idempotent; a retry
    // must create a new row instead of turning failure into success.
    if (terminal(current.status)) return current
    const updated = await tx.implementationTaskAttempt.update({
      where: { id: current.id },
      data,
    })
    await touchExecutionPresence(
      tx,
      params.tenantId,
      params.executionId,
      params.updatedAt
    )
    return updated
  }
  if (current && !terminal(current.status))
    await tx.implementationTaskAttempt.update({
      where: { id: current.id },
      data: {
        status: 'failed',
        failureReason:
          current.failureReason ?? 'Superseded by an explicit retry.',
        completedAt: params.updatedAt,
        updatedAt: params.updatedAt,
      },
    })
  const created = await tx.implementationTaskAttempt.create({
    data: {
      ...where,
      ...data,
      id: generateId('implementationTaskAttempt'),
      sourceRef: params.sourceRef ?? null,
      attemptNumber: (current?.attemptNumber ?? 0) + 1,
      startedAt: params.startedAt,
      createdAt: params.updatedAt,
    },
  })
  await touchExecutionPresence(
    tx,
    params.tenantId,
    params.executionId,
    params.updatedAt
  )
  return created
}

async function touchExecutionPresence(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionId: string | null,
  timestamp: bigint
) {
  if (!executionId) return
  const execution = await tx.agentExecution.findFirst({
    where: { tenantId, id: executionId, status: 'running' },
    select: { harnessSessionId: true },
  })
  if (!execution) return
  await tx.agentExecution.updateMany({
    where: { tenantId, id: executionId, status: 'running' },
    data: { updatedAt: timestamp },
  })
  if (execution.harnessSessionId)
    await tx.harnessSession.updateMany({
      where: {
        tenantId,
        id: execution.harnessSessionId,
        status: 'active',
      },
      data: { lastSeenAt: timestamp, updatedAt: timestamp },
    })
}

// Native snapshots have no explicit retry token. A terminal-to-active change
// starts the next attempt; terminal deliveries remain immutable. Batch reads
// and writes keep a full 200-task snapshot practical over a remote connection.
export async function writeNativeTaskAttempts(
  tx: Prisma.TransactionClient,
  params: AttemptWrite[]
) {
  if (!params.length) return
  const { tenantId, runId } = params[0]
  const taskIds = params.map((row) => row.taskId).sort()
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM projects_implementation_tasks WHERE tenant_id = ${tenantId} AND id IN (${Prisma.join(taskIds)}) ORDER BY id FOR UPDATE`
  )
  const history = await tx.implementationTaskAttempt.findMany({
    where: { tenantId, runId, taskId: { in: taskIds } },
    orderBy: { attemptNumber: 'desc' },
  })
  const current = new Map<string, (typeof history)[number]>()
  for (const row of history)
    if (!current.has(row.taskId)) current.set(row.taskId, row)
  const creates: Prisma.ImplementationTaskAttemptCreateManyInput[] = []
  const updates: { id: string; data: ReturnType<typeof attemptData> }[] = []
  for (const row of params) {
    const previous = current.get(row.taskId)
    if (previous && terminal(previous.status) && terminal(row.status)) continue
    if (!previous || terminal(previous.status))
      creates.push({
        id: generateId('implementationTaskAttempt'),
        tenantId,
        taskId: row.taskId,
        runId,
        ...attemptData(row, null),
        attemptNumber: (previous?.attemptNumber ?? 0) + 1,
        createdAt: row.updatedAt,
      })
    else
      updates.push({
        id: previous.id,
        data: attemptData(row, previous.startedAt),
      })
  }
  if (creates.length)
    await tx.implementationTaskAttempt.createMany({ data: creates })
  if (updates.length)
    await tx.$executeRaw(Prisma.sql`
    UPDATE projects_implementation_task_attempts AS attempt
    SET status = input.status, execution_id = input.execution_id, started_at = input.started_at,
        completed_at = input.completed_at, failure_reason = input.failure_reason, updated_at = input.updated_at
    FROM (VALUES ${Prisma.join(updates.map(({ id, data }) => Prisma.sql`(${id}::text, ${data.status}::text, ${data.executionId}::text, ${data.startedAt}::bigint, ${data.completedAt}::bigint, ${data.failureReason}::text, ${data.updatedAt}::bigint)`))})
      AS input(id, status, execution_id, started_at, completed_at, failure_reason, updated_at)
    WHERE attempt.tenant_id = ${tenantId} AND attempt.run_id = ${runId} AND attempt.id = input.id
  `)
  for (const row of params)
    await touchExecutionPresence(tx, row.tenantId, row.executionId, row.updatedAt)
}

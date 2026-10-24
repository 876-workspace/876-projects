import type { Prisma } from '../../db/generated/prisma/client.js'
import { createHash } from 'node:crypto'
import { validateSemanticTasks } from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
  nullableToDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as issueService from '../issues/index.js'
import * as sessionService from '../harness-sessions/index.js'
import * as plansService from '../plans/index.js'
import {
  assertRunMutable,
  getDevelopmentPolicy,
  resolveEnabledTenant,
  resolveRun,
  retrieveExecution,
} from '../delivery/index.js'
import * as repository from './run-task.repository.js'
import { taskLifecycleTimestamps } from './run-task.lifecycle.js'
import {
  serializeRunTask,
  serializeTaskAttempt,
  serializeTaskSyncResult,
  type SerializedRunTask,
} from './run-task.serializers.js'
import type {
  CreateTaskBody,
  SyncTasksBody,
  UpdateTaskBody,
} from './run-task.schemas.js'
import type { RunTaskDeleted, RunTaskSyncResult } from '@876/projects/contracts'

function now() {
  return toDbUnixSeconds(nowUnixSeconds())
}

type IssueContext = {
  tenantId: string
  projectId: string
  issueId: string
}

async function resolveIssueContext(
  organizationId: string,
  issueRef: string
): Promise<{ error: ProjectsError } | IssueContext> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { error: tenant.error }
  const issue = await issueService.retrieve(organizationId, issueRef)
  if (issue.error !== null) return { error: issue.error }
  if (!issue.data.projectId)
    return { error: getError('projects/issue-project-required') }
  return {
    tenantId: tenant.data.id,
    projectId: issue.data.projectId,
    issueId: issue.data.id,
  }
}

async function resolveRunForIssue(
  tenantId: string,
  issueId: string,
  runId: string | null | undefined,
  mutable: boolean
) {
  if (!runId) return { run: null, error: null } as const
  const run = await resolveRun(tenantId, runId)
  if (run.error !== null) return { run: null, error: run.error } as const
  if (run.data.issueId !== issueId)
    return {
      run: null,
      error: getError('projects/invalid-request', {
        description: 'The Run does not belong to this issue.',
      }),
    } as const
  if (mutable) {
    const error = assertRunMutable(run.data)
    if (error) return { run: null, error } as const
  }
  return { run: run.data, error: null } as const
}

async function validateExecutionForIssue(
  organizationId: string,
  tenantId: string,
  issueId: string,
  executionId: string | null | undefined,
  requiredRunId?: string | null
) {
  if (!executionId) return null
  const execution = await retrieveExecution(organizationId, executionId)
  if (execution.error !== null) return execution.error
  const run = await resolveRunForIssue(
    tenantId,
    issueId,
    execution.data.runId,
    false
  )
  if (run.error === null && requiredRunId && run.run?.id !== requiredRunId)
    return getError('projects/invalid-request', {
      description: 'An assigned execution must belong to the task’s run.',
    })
  return run.error
}

async function validatePlanPage(
  organizationId: string,
  projectId: string,
  issueId: string,
  planId: string | null | undefined
) {
  if (!planId) return null
  const page = await plansService.retrievePage(
    organizationId,
    projectId,
    planId
  )
  if (page.error !== null) return page.error
  if (
    page.data.projectId !== projectId ||
    page.data.issueId !== issueId ||
    page.data.kind !== 'plan'
  )
    return getError('projects/invalid-request', {
      description:
        'An implementation task plan must be an Plan for the same issue.',
    })
  return null
}

export async function listIssueTasks(
  organizationId: string,
  issueRef: string
): Promise<ServiceResult<SerializedRunTask[]>> {
  const context = await resolveIssueContext(organizationId, issueRef)
  if ('error' in context) return { data: null, error: context.error }
  const rows = await repository.listByIssue(context.tenantId, context.issueId)
  return { data: rows.map(serializeRunTask), error: null }
}

export async function listRunTasks(
  organizationId: string,
  runId: string
): Promise<ServiceResult<SerializedRunTask[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error !== null) return { data: null, error: run.error }
  const rows = await repository.listByIssue(
    tenant.data.id,
    run.data.issueId,
    run.data.id
  )
  return { data: rows.map(serializeRunTask), error: null }
}

export async function createTask(
  organizationId: string,
  issueRef: string,
  body: CreateTaskBody
): Promise<ServiceResult<SerializedRunTask>> {
  const violations = validateSemanticTasks([body])
  if (violations.length > 0)
    return {
      data: null,
      error: getError('projects/task-structural-wrapper', {
        description: violations.map((item) => item.message).join('\n'),
      }),
    }
  const context = await resolveIssueContext(organizationId, issueRef)
  if ('error' in context) return { data: null, error: context.error }
  const runResolution = await resolveRunForIssue(
    context.tenantId,
    context.issueId,
    body.runId,
    true
  )
  if (runResolution.error !== null)
    return { data: null, error: runResolution.error }
  if (body.parentTaskId) {
    const parent = await repository.retrieveTask(
      context.tenantId,
      body.parentTaskId
    )
    if (!parent || parent.issueId !== context.issueId)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description: 'The parent task must belong to the same issue.',
        }),
      }
  }
  const planError = await validatePlanPage(
    organizationId,
    context.projectId,
    context.issueId,
    body.planId
  )
  if (planError !== null) return { data: null, error: planError }
  for (const executionId of [body.createdByExecutionId]) {
    const executionError = await validateExecutionForIssue(
      organizationId,
      context.tenantId,
      context.issueId,
      executionId
    )
    if (executionError !== null) return { data: null, error: executionError }
  }
  const assignmentError = await validateExecutionForIssue(
    organizationId,
    context.tenantId,
    context.issueId,
    body.assignedExecutionId,
    runResolution.run?.id
  )
  if (assignmentError !== null) return { data: null, error: assignmentError }
  if (body.sourceRef) {
    const prior = await repository.retrieveBySourceRef(
      context.tenantId,
      body.sourceRef
    )
    if (prior) {
      if (prior.issueId !== context.issueId)
        return {
          data: null,
          error: getError('projects/invalid-request', {
            description: 'The task source reference is already in use.',
          }),
        }
      const runId = runResolution.run?.id
      if (!runId) return { data: serializeRunTask(prior), error: null }
      const current = await repository.retrieveTask(
        context.tenantId,
        prior.id,
        runId
      )
      if (current?.runAttempt)
        return { data: serializeRunTask(current), error: null }
      const timestamp = now()
      const attached = await repository.updateTask(
        context.tenantId,
        prior.id,
        { revision: prior.revision, updatedAt: prior.updatedAt },
        {
          tenantId: context.tenantId,
          taskId: prior.id,
          runId,
          executionId: body.assignedExecutionId ?? null,
          status: body.status ?? 'pending',
          startedAt: null,
          completedAt: null,
          failureReason: null,
          updatedAt: timestamp,
        }
      )
      return attached
        ? { data: serializeRunTask(attached), error: null }
        : { data: null, error: getError('projects/run-immutable') }
    }
  }
  const existing = await repository.listByIssue(
    context.tenantId,
    context.issueId
  )
  const timestamp = now()
  try {
    const row = await repository.createTask({
      id: generateId('runTask'),
      tenantId: context.tenantId,
      projectId: context.projectId,
      issueId: context.issueId,
      planId: body.planId ?? null,
      milestoneKey: body.milestoneKey ?? null,
      parentTaskId: body.parentTaskId ?? null,
      key: body.key ?? null,
      title: body.title,
      content: body.content ?? null,
      activeForm: body.activeForm ?? null,
      taskClass: body.taskClass ?? null,
      description: body.description ?? '',
      status: body.status ?? 'pending',
      position: body.position ?? existing.length,
      priority: body.priority ?? 'none',
      origin: body.origin ?? 'projects',
      sourceRef: body.sourceRef ?? null,
      createdByUserId: body.createdByUserId ?? null,
      createdByExecutionId: body.createdByExecutionId ?? null,
      assignedExecutionId: body.assignedExecutionId ?? null,
      blockingReason: body.blockingReason ?? null,
      ...taskLifecycleTimestamps(
        body.status ?? 'pending',
        { startedAt: null, completedAt: null, canceledAt: null },
        timestamp
      ),
      revision: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
      runId: runResolution.run?.id,
      executionId: body.assignedExecutionId,
    })
    if (!row) return { data: null, error: getError('projects/run-immutable') }
    return { data: serializeRunTask(row), error: null }
  } catch (error) {
    if ((error as { code?: string })?.code !== 'P2002') throw error
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'The task key or source reference is already in use.',
      }),
    }
  }
}

export async function createRunTask(
  organizationId: string,
  runId: string,
  body: CreateTaskBody
): Promise<ServiceResult<SerializedRunTask>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error !== null) return { data: null, error: run.error }
  return createTask(organizationId, run.data.issueId, { ...body, runId })
}

export async function retrieveTask(
  organizationId: string,
  taskId: string,
  runId?: string
): Promise<ServiceResult<SerializedRunTask>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const row = await repository.retrieveTask(tenant.data.id, taskId, runId)
  if (!row)
    return {
      data: null,
      error: getError('projects/run-task-not-found'),
    }
  return { data: serializeRunTask(row), error: null }
}

export async function updateTask(
  organizationId: string,
  taskId: string,
  body: UpdateTaskBody
): Promise<ServiceResult<SerializedRunTask>> {
  const violations = validateSemanticTasks([
    { ...body, title: body.title ?? '' },
  ])
  if (violations.length > 0)
    return {
      data: null,
      error: getError('projects/task-structural-wrapper', {
        description: violations.map((item) => item.message).join('\n'),
      }),
    }
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const tenantId = tenant.data.id
  const existing = await repository.retrieveTask(tenantId, taskId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/run-task-not-found'),
    }
  const runResolution = await resolveRunForIssue(
    tenantId,
    existing.issueId,
    body.runId,
    true
  )
  if (runResolution.error !== null)
    return { data: null, error: runResolution.error }
  if (body.parentTaskId) {
    const parent = await repository.retrieveTask(tenantId, body.parentTaskId)
    if (!parent || parent.issueId !== existing.issueId || parent.id === taskId)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description:
            'The parent task must be another task on the same issue.',
        }),
      }
  }
  if (body.parentTaskId) {
    let ancestor = await repository.retrieveTask(tenantId, body.parentTaskId)
    const ancestors = new Set<string>()
    while (ancestor) {
      if (ancestor.id === taskId || ancestors.has(ancestor.id))
        return {
          data: null,
          error: getError('projects/invalid-request', {
            description:
              'Implementation task parent relationships must be acyclic.',
          }),
        }
      ancestors.add(ancestor.id)
      ancestor = ancestor.parentTaskId
        ? await repository.retrieveTask(tenantId, ancestor.parentTaskId)
        : null
    }
  }
  const planError = await validatePlanPage(
    organizationId,
    existing.projectId,
    existing.issueId,
    body.planId
  )
  if (planError !== null) return { data: null, error: planError }
  if (body.assignedExecutionId !== undefined) {
    const executionError = await validateExecutionForIssue(
      organizationId,
      tenantId,
      existing.issueId,
      body.assignedExecutionId,
      runResolution.run?.id
    )
    if (executionError !== null) return { data: null, error: executionError }
  }
  const timestamp = now()
  const nextStatus = body.status ?? existing.status
  const row = await repository.updateTask(
    tenantId,
    taskId,
    {
      ...(body.planId !== undefined ? { planId: body.planId } : {}),
      ...(body.milestoneKey !== undefined
        ? { milestoneKey: body.milestoneKey }
        : {}),
      ...(body.parentTaskId !== undefined
        ? { parentTaskId: body.parentTaskId }
        : {}),
      ...(body.title !== undefined ? { title: body.title } : {}),
      ...(body.content !== undefined ? { content: body.content } : {}),
      ...(body.activeForm !== undefined ? { activeForm: body.activeForm } : {}),
      ...(body.taskClass !== undefined ? { taskClass: body.taskClass } : {}),
      ...(body.description !== undefined
        ? { description: body.description }
        : {}),
      ...(body.status !== undefined ? { status: body.status } : {}),
      ...(body.position !== undefined ? { position: body.position } : {}),
      ...(body.priority !== undefined ? { priority: body.priority } : {}),
      ...(body.sourceRef !== undefined ? { sourceRef: body.sourceRef } : {}),
      ...(body.assignedExecutionId !== undefined
        ? { assignedExecutionId: body.assignedExecutionId }
        : {}),
      ...(body.blockingReason !== undefined
        ? { blockingReason: body.blockingReason }
        : {}),
      ...taskLifecycleTimestamps(nextStatus, existing, timestamp, {
        ...(body.startedAt !== undefined
          ? { startedAt: nullableToDbUnixSeconds(body.startedAt) }
          : {}),
        ...(body.completedAt !== undefined
          ? { completedAt: nullableToDbUnixSeconds(body.completedAt) }
          : {}),
        ...(body.canceledAt !== undefined
          ? { canceledAt: nullableToDbUnixSeconds(body.canceledAt) }
          : {}),
      }),
      revision: existing.revision + 1,
      updatedAt: timestamp,
    },
    runResolution.run
      ? {
          tenantId,
          taskId,
          runId: runResolution.run.id,
          executionId:
            body.assignedExecutionId !== undefined
              ? body.assignedExecutionId
              : existing.assignedExecutionId,
          status: body.attemptStatus ?? nextStatus,
          retry: body.retry,
          sourceRef: body.attemptSourceRef,
          startedAt: ['in-progress', 'completed'].includes(
            body.attemptStatus ?? nextStatus
          )
            ? timestamp
            : null,
          completedAt: null,
          failureReason: body.blockingReason ?? null,
          updatedAt: timestamp,
        }
      : undefined
  )
  if (!row) return { data: null, error: getError('projects/run-immutable') }
  return { data: serializeRunTask(row), error: null }
}

export async function deleteTask(
  organizationId: string,
  taskId: string
): Promise<ServiceResult<RunTaskDeleted>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const existing = await repository.retrieveTask(tenant.data.id, taskId)
  if (!existing)
    return {
      data: null,
      error: getError('projects/run-task-not-found'),
    }
  if (existing.status !== 'canceled')
    await repository.updateTask(tenant.data.id, taskId, {
      status: 'canceled',
      canceledAt: now(),
      revision: existing.revision + 1,
      updatedAt: now(),
    })
  return {
    data: { object: 'projects.run-task', id: taskId, deleted: true },
    error: null,
  }
}

export async function listAttempts(organizationId: string, taskId: string) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const task = await repository.retrieveTask(tenant.data.id, taskId)
  if (!task)
    return {
      data: null,
      error: getError('projects/run-task-not-found'),
    }
  const rows = await repository.listAttempts(tenant.data.id, taskId)
  return { data: rows.map(serializeTaskAttempt), error: null }
}

/**
 * Attempt windows for a whole Run, preserving multi-attempt history
 * per task (unlike the single latest runAttempt on the task view).
 * Times are unix seconds; null bounds mean open-ended.
 */
export type RunTaskAttemptWindow = {
  taskId: string
  executionId: string | null
  startedAt: number | null
  completedAt: number | null
  createdAt: number
  updatedAt: number
  taskStartedAt: number | null
  taskCompletedAt: number | null
  taskCanceledAt: number | null
  taskAssignedExecutionId: string | null
}

export async function listAttemptsByRun(
  organizationId: string,
  runId: string
): Promise<ServiceResult<RunTaskAttemptWindow[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error !== null) return { data: null, error: run.error }
  const rows = await repository.listAttemptsByRun(tenant.data.id, run.data.id)
  return {
    data: rows.map((row) => ({
      taskId: row.taskId,
      executionId: row.executionId,
      startedAt: nullableFromDbUnixSeconds(row.startedAt),
      completedAt: nullableFromDbUnixSeconds(row.completedAt),
      createdAt: fromDbUnixSeconds(row.createdAt),
      updatedAt: fromDbUnixSeconds(row.updatedAt),
      taskStartedAt: nullableFromDbUnixSeconds(row.task.startedAt),
      taskCompletedAt: nullableFromDbUnixSeconds(row.task.completedAt),
      taskCanceledAt: nullableFromDbUnixSeconds(row.task.canceledAt),
      taskAssignedExecutionId: row.task.assignedExecutionId,
    })),
    error: null,
  }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(
      ([a], [b]) => a.localeCompare(b)
    )
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export async function syncTasks(
  organizationId: string,
  runId: string,
  body: SyncTasksBody
): Promise<ServiceResult<RunTaskSyncResult>> {
  const violations = validateSemanticTasks(body.tasks)
  if (violations.length > 0)
    return {
      data: null,
      error: getError('projects/task-structural-wrapper', {
        description: violations.map((item) => item.message).join('\n'),
      }),
    }
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return { data: null, error: tenant.error }
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error !== null) return { data: null, error: run.error }
  const immutable = assertRunMutable(run.data)
  if (immutable) return { data: null, error: immutable }
  const policy = await getDevelopmentPolicy(organizationId, run.data.projectId)
  if (policy.error !== null) return { data: null, error: policy.error }
  if (!policy.data.nativeTaskSync)
    return {
      data: null,
      error: getError('projects/native-task-sync-unsupported'),
    }
  const sessionResult = await sessionService.retrieveSession(
    organizationId,
    body.source.sessionId
  )
  if (sessionResult.error?.code === 'projects/harness-session-not-found')
    return {
      data: null,
      error: getError('projects/native-task-source-missing'),
    }
  if (sessionResult.error !== null)
    return { data: null, error: sessionResult.error }
  const session = sessionResult.data
  const sessionScope = await sessionService.resolveTenantSession(
    tenant.data.id,
    session.id,
    run.data.projectId
  )
  if (sessionScope) return { data: null, error: sessionScope }
  if (!session.harnessKey || session.harnessKey !== body.source.harnessKey)
    return {
      data: null,
      error: getError('projects/task-sync-session-mismatch'),
    }
  const duplicateIds = new Set<string>()
  for (const item of body.tasks) {
    if (duplicateIds.has(item.externalTaskId))
      return {
        data: null,
        error: getError('projects/native-task-snapshot-invalid', {
          description: `Duplicate native task identity: ${item.externalTaskId}.`,
        }),
      }
    duplicateIds.add(item.externalTaskId)
  }
  const parentById = new Map(
    body.tasks.map((item) => [
      item.externalTaskId,
      item.parentExternalTaskId ?? null,
    ])
  )
  for (const [externalTaskId, parentId] of parentById) {
    if (parentId && !parentById.has(parentId))
      return {
        data: null,
        error: getError('projects/native-task-snapshot-invalid', {
          description: `Native task ${externalTaskId} refers to a parent outside this snapshot.`,
        }),
      }
    const ancestors = new Set([externalTaskId])
    let ancestor = parentId
    while (ancestor) {
      if (ancestors.has(ancestor))
        return {
          data: null,
          error: getError('projects/native-task-snapshot-invalid', {
            description: 'Native task parent relationships must be acyclic.',
          }),
        }
      ancestors.add(ancestor)
      ancestor = parentById.get(ancestor) ?? null
    }
  }
  const snapshotRows = body.tasks.map((item, index) => ({
    content: item.content ?? null,
    activeForm: item.activeForm ?? null,
    taskClass: item.taskClass ?? null,
    externalTaskId: item.externalTaskId,
    title: item.title,
    status: item.status ?? 'pending',
    parentExternalTaskId: item.parentExternalTaskId ?? null,
    position: item.position ?? index,
    metadata: item.metadata ?? null,
  }))
  const snapshotHash = createHash('sha256')
    .update(
      stableJson({
        authoritative: body.authoritative ?? false,
        tasks: [...snapshotRows].sort((a, b) =>
          a.externalTaskId.localeCompare(b.externalTaskId)
        ),
      })
    )
    .digest('hex')
  const timestamp = now()
  const result = await repository.applyNativeTaskSnapshot({
    stateId: generateId('runTaskSyncState'),
    tenantId: tenant.data.id,
    projectId: run.data.projectId,
    issueId: run.data.issueId,
    runId,
    sessionId: session.id,
    harnessKey: body.source.harnessKey,
    listId: body.source.listId ?? '',
    revision: body.revision ?? null,
    snapshotHash,
    authoritative: body.authoritative ?? false,
    rows: snapshotRows.map((item) => ({
      ...item,
      id: generateId('runTask'),
    })),
    timestamp,
  })
  if ('immutable' in result)
    return { data: null, error: getError('projects/run-immutable') }
  if ('conflict' in result)
    return {
      data: null,
      error: getError('projects/task-sync-session-mismatch', {
        description:
          'This native task identity is already attached to another issue in the same harness session.',
      }),
    }
  if (result.stale)
    return { data: null, error: getError('projects/stale-task-revision') }
  return {
    data: serializeTaskSyncResult({
      created: result.created,
      updated: result.updated,
      unchanged: result.unchanged,
      removed: result.removed,
      revision: result.revision,
    }),
    error: null,
  }
}

/** Preserve task-attempt writes inside the caller's transaction. */
export function createRunTaskInTransaction(
  params: Parameters<typeof repository.createTask>[0],
  transaction: Prisma.TransactionClient
) {
  return repository.createTask(params, transaction)
}

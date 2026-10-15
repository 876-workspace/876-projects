import { createHash } from 'node:crypto'
import {
  effectiveTaskProjection,
  isActionAuthorized,
  reconcileTodoSnapshot,
  taskClassSchema,
} from '@876/projects/contracts'
import {
  resolveEnabledTenant,
  resolveRun,
  assertRunMutable,
} from '../delivery/index.js'
import {
  currentAuthorization,
  retrieveSession,
} from '../harness-sessions/index.js'
import { getError } from '../../http/errors.js'
import type { SyncTasksBody } from './run-task.schemas.js'
import { syncTasks } from './run-task.service.js'
import * as repository from './native-checklist.repository.js'
import { retrieve as retrieveIssue } from '../issues/index.js'

export async function ingestNativeChecklist(
  organizationId: string,
  runId: string,
  body: SyncTasksBody
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error) return run
  const immutable = assertRunMutable(run.data)
  if (immutable) return { data: null, error: immutable }
  const session = await retrieveSession(organizationId, body.source.sessionId)
  if (session.error) return session
  if (
    session.data.status !== 'active' ||
    session.data.projectId !== run.data.projectId ||
    session.data.harnessKey !== body.source.harnessKey
  )
    return {
      data: null,
      error: getError('projects/authorization-context-unavailable'),
    }
  const authorization = await currentAuthorization(
    organizationId,
    session.data.id,
    run.data.issueId
  )
  if (authorization.error) return authorization
  if (
    !isActionAuthorized(authorization.data.permission, 'implement') &&
    !isActionAuthorized(authorization.data.permission, 'fix')
  )
    return { data: null, error: getError('projects/authorization-denied') }
  const issue = await retrieveIssue(organizationId, run.data.issueId)
  if (issue.error) return issue
  const trackingSystemWork = issue.data.labels.some(
    (label) => label.name === 'tracking-system'
  )
  const items = body.tasks.map((task) => ({
    externalTaskId: task.externalTaskId,
    title: task.title,
    content: task.content ?? null,
    activeForm: task.activeForm ?? null,
    status: task.status ?? 'pending',
    taskClass: task.taskClass ?? null,
    position: task.position ?? 0,
    ...effectiveTaskProjection(task, trackingSystemWork),
  }))
  const raw = await repository.recordSnapshot({
    tenantId: tenant.data.id,
    runId,
    sessionId: session.data.id,
    snapshotHash: createHash('sha256')
      .update(JSON.stringify(body))
      .digest('hex'),
    items,
  })
  try {
    // Some harnesses repeat a todo without a stable ID. Preserve the raw list,
    // but project each external identity only once into canonical Tasks.
    const semantic = [
      ...new Map(
        items
          .filter((task) => task.headlineEligible)
          .map((task) => [task.externalTaskId, task])
      ).values(),
    ]
    const known = await repository.knownIdentities(
      tenant.data.id,
      runId,
      session.data.id,
      body.source.listId ?? ''
    )
    const reconciliation = reconcileTodoSnapshot(
      semantic.map((task) => ({
        nativeId: task.externalTaskId.startsWith('title:')
          ? null
          : task.externalTaskId,
        title: task.title,
        activeForm: task.activeForm,
        status: task.status ?? 'pending',
      })),
      known
    )
    const tasks = semantic.map((task, index) => {
      const decision = reconciliation.decisions.get(index)
      return {
        title: task.title,
        content: task.content,
        activeForm: task.activeForm,
        status: task.status,
        position: task.position,
        taskClass: taskClassSchema.parse(task.effectiveTaskClass),
        parentExternalTaskId: null,
        externalTaskId:
          decision?.kind === 'matched'
            ? decision.externalTaskId
            : task.externalTaskId,
      }
    })
    const result = await syncTasks(organizationId, runId, {
      ...body,
      authoritative: true,
      tasks,
    })
    await repository.markSnapshot(raw.id, result.error ? 'degraded' : 'synced')
    return result
  } catch (error) {
    await repository.markSnapshot(raw.id, 'degraded')
    throw error
  }
}

export async function listNativeChecklists(
  organizationId: string,
  runId: string
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error) return run
  const rows = await repository.latestSnapshots(tenant.data.id, runId)
  return {
    data: rows.map((row) => ({
      ...row,
      object: 'native-checklist-snapshot' as const,
      createdAt: Number(row.createdAt),
    })),
    error: null,
  }
}

import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { retrieve as retrieveIssue } from '../issues/index.js'
import { retrieveExecution } from './delivery.execution-service.js'
import { resolveEnabledTenant, resolveRun } from './delivery.service.js'
import * as repository from './delivery.dispatch-repository.js'
import type {
  DispatchClaim,
  DispatchEnqueue,
  DispatchFinish,
  DispatchLease,
} from './delivery.dispatch-schemas.js'

async function authorizeParent(
  organizationId: string,
  runId: string,
  parentExecutionId: string
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error) return run
  const parent = await retrieveExecution(organizationId, parentExecutionId)
  if (
    parent.error ||
    parent.data.runId !== runId ||
    parent.data.role !== 'orchestrator' ||
    !['queued', 'running'].includes(parent.data.status)
  )
    return { data: null, error: getError('projects/forbidden') }
  return {
    data: {
      tenantId: tenant.data.id,
      projectId: run.data.projectId,
      isRoot: parent.data.parentExecutionId === null,
    },
    error: null,
  } as const
}

function wire(value: unknown): unknown {
  if (typeof value === 'bigint') return Number(value)
  if (Array.isArray(value)) return value.map(wire)
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, wire(item)])
    )
  return value
}

export async function enqueue(
  organizationId: string,
  runId: string,
  input: DispatchEnqueue
) {
  const parent = await authorizeParent(
    organizationId,
    runId,
    input.parentExecutionId
  )
  if (parent.error) return parent
  const issue = await retrieveIssue(organizationId, input.issueId)
  if (issue.error || issue.data.projectId !== parent.data.projectId)
    return { data: null, error: getError('projects/forbidden') }
  try {
    const item = await repository.enqueue(
      parent.data.tenantId,
      runId,
      generateId('dispatchItem'),
      { ...input, issueId: issue.data.id },
      toDbUnixSeconds(nowUnixSeconds())
    )
    return item
      ? { data: wire(item), error: null }
      : {
          data: null,
          error: getError('projects/invalid-request', {
            description:
              'Task, Brief, issue or dependencies are outside the Run.',
          }),
        }
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002')
      return { data: null, error: getError('projects/task-already-delegated') }
    throw error
  }
}
export async function list(
  organizationId: string,
  runId: string,
  parentExecutionId: string
) {
  const parent = await authorizeParent(organizationId, runId, parentExecutionId)
  if (parent.error) return parent
  return {
    data: wire(
      await repository.list(parent.data.tenantId, runId, parentExecutionId)
    ),
    error: null,
  }
}
export async function retry(
  organizationId: string,
  runId: string,
  itemId: string,
  input: {
    parentExecutionId: string
    additionalPolicy: NonNullable<DispatchEnqueue['policy']>
  }
) {
  const parent = await authorizeParent(
    organizationId,
    runId,
    input.parentExecutionId
  )
  if (parent.error) return parent
  const item = await repository.retry(
    parent.data.tenantId,
    runId,
    itemId,
    input.parentExecutionId,
    input.additionalPolicy,
    toDbUnixSeconds(nowUnixSeconds())
  )
  return item
    ? { data: wire(item), error: null }
    : {
        data: null,
        error: getError('projects/invalid-request', {
          description:
            'The item is not blocked or needs an additional retry policy.',
        }),
      }
}
export async function configure(
  organizationId: string,
  runId: string,
  input: {
    parentExecutionId: string
    concurrency?: number
    maxDelegationDepth?: number
    profiles?: Record<string, string>
    policy?: NonNullable<DispatchEnqueue['policy']>
  }
) {
  const parent = await authorizeParent(
    organizationId,
    runId,
    input.parentExecutionId
  )
  if (parent.error) return parent
  if (!parent.data.isRoot)
    return { data: null, error: getError('projects/forbidden') }
  const result = await repository.configure(parent.data.tenantId, runId, input)
  return result
    ? { data: result, error: null }
    : { data: null, error: getError('projects/invalid-request') }
}
export async function supervisorLease(
  organizationId: string,
  runId: string,
  input: {
    parentExecutionId: string
    leaseId?: string
    leaseSeconds: number
    release: boolean
  }
) {
  const parent = await authorizeParent(
    organizationId,
    runId,
    input.parentExecutionId
  )
  if (parent.error) return parent
  const result = await repository.supervisorLease(
    parent.data.tenantId,
    runId,
    input,
    toDbUnixSeconds(nowUnixSeconds())
  )
  return result
    ? { data: result, error: null }
    : {
        data: null,
        error: getError('projects/invalid-request', {
          description: 'Another supervisor owns the Run lease.',
        }),
      }
}
export async function claim(
  organizationId: string,
  runId: string,
  input: DispatchClaim
) {
  const parent = await authorizeParent(
    organizationId,
    runId,
    input.parentExecutionId
  )
  if (parent.error) return parent
  const assignment = await repository.claim(
    parent.data.tenantId,
    runId,
    input,
    toDbUnixSeconds(nowUnixSeconds())
  )
  return { data: { assignment: wire(assignment) }, error: null }
}
export async function heartbeat(
  organizationId: string,
  runId: string,
  itemId: string,
  input: DispatchLease
) {
  const parent = await authorizeParent(
    organizationId,
    runId,
    input.parentExecutionId
  )
  if (parent.error) return parent
  const accepted = await repository.heartbeat(
    parent.data.tenantId,
    runId,
    itemId,
    input,
    toDbUnixSeconds(nowUnixSeconds())
  )
  return accepted
    ? { data: { accepted }, error: null }
    : {
        data: null,
        error: getError('projects/invalid-request', {
          description:
            'Dispatch lease is expired or does not belong to the caller.',
        }),
      }
}
export async function finish(
  organizationId: string,
  runId: string,
  itemId: string,
  input: DispatchFinish
) {
  const parent = await authorizeParent(
    organizationId,
    runId,
    input.parentExecutionId
  )
  if (parent.error) return parent
  const result = await repository.finish(
    parent.data.tenantId,
    runId,
    itemId,
    input,
    toDbUnixSeconds(nowUnixSeconds())
  )
  return result
    ? { data: result, error: null }
    : {
        data: null,
        error: getError('projects/invalid-request', {
          description:
            'Dispatch lease is invalid or the worker is still active.',
        }),
      }
}

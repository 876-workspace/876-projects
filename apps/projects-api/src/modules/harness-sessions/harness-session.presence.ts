import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import type { PresenceFailureCode } from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import {
  resolveEnabledTenant,
  retrieveExecution,
  retrieveRun,
  isTerminalRunStatus,
} from '../delivery/index.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { getLogger } from '../../platform/logger.js'
import * as repository from './harness-session.repository.js'

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

/** Diagnostics never change session status, activity timestamps, or leases. */
export async function recordPresenceFailure(
  organizationId: string,
  sessionId: string,
  code: PresenceFailureCode
): Promise<ServiceResult<{ recorded: boolean }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const recorded = await repository.recordPresenceFailure(
    tenant.data.id,
    sessionId,
    code,
    BigInt(nowUnixSeconds())
  )
  return { data: { recorded: recorded > 0 }, error: null }
}

/** Only a privileged adapter may mint a capability for its linked execution. */
export async function beginPresence(
  organizationId: string,
  sessionId: string,
  executionId: string
): Promise<ServiceResult<{ token: string }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const [session, execution] = await Promise.all([
    repository.retrieveSession(tenant.data.id, sessionId),
    retrieveExecution(organizationId, executionId),
  ])
  if (execution.error) return execution
  if (
    !session ||
    !session.projectId ||
    session.status !== 'active' ||
    execution.data.status !== 'running' ||
    execution.data.harnessSessionId !== session.id
  ) {
    if (session)
      await repository.recordPresenceFailure(
        tenant.data.id,
        session.id,
        'identity',
        BigInt(nowUnixSeconds())
      )
    getLogger('harness-presence').warn(
      { organizationId, sessionId, executionId, code: 'identity' },
      'presence_refused'
    )
    return { data: null, error: getError('projects/execution-session-invalid') }
  }
  const run = await retrieveRun(organizationId, execution.data.runId)
  if (run.error) return run
  if (run.data.projectId !== session.projectId) {
    await repository.recordPresenceFailure(
      tenant.data.id,
      session.id,
      'project-mismatch',
      BigInt(nowUnixSeconds())
    )
    return { data: null, error: getError('projects/execution-session-invalid') }
  }
  const token = randomBytes(32).toString('hex')
  const timestamp = BigInt(nowUnixSeconds())
  let endedLeaseHash: string | null = null
  const previousExecutionId = session.metadata?.leaseExecutionId
  if (
    typeof previousExecutionId === 'string' &&
    previousExecutionId !== executionId
  ) {
    const previous = await retrieveExecution(
      organizationId,
      previousExecutionId
    )
    if (previous.error) return previous
    if (
      !['queued', 'running'].includes(previous.data.status) &&
      typeof session.metadata?.leaseTokenHash === 'string'
    )
      endedLeaseHash = session.metadata.leaseTokenHash
  }
  const claimed = await repository.claimPresence(
    tenant.data.id,
    session.id,
    executionId,
    hash(token),
    timestamp,
    endedLeaseHash
  )
  if (!claimed) {
    await repository.recordPresenceFailure(
      tenant.data.id,
      session.id,
      'lease-owned',
      timestamp
    )
    return { data: null, error: getError('projects/execution-session-invalid') }
  }
  return { data: { token }, error: null }
}

/** Capability is bound to this tenant/session; no event, prompt or report write. */
export async function renewPresence(
  organizationId: string,
  sessionId: string,
  token: string
): Promise<ServiceResult<{ observedAt: number }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const session = await repository.retrieveSession(tenant.data.id, sessionId)
  const expected = session?.metadata?.leaseTokenHash
  const supplied = hash(token)
  if (
    !session ||
    session.status !== 'active' ||
    typeof expected !== 'string' ||
    expected.length !== supplied.length ||
    !timingSafeEqual(Buffer.from(expected), Buffer.from(supplied))
  ) {
    if (session)
      await repository.recordPresenceFailure(
        tenant.data.id,
        session.id,
        'capability',
        BigInt(nowUnixSeconds())
      )
    return { data: null, error: getError('projects/execution-session-invalid') }
  }
  const executionId = session.metadata?.leaseExecutionId
  if (typeof executionId !== 'string')
    return { data: null, error: getError('projects/execution-session-invalid') }
  const execution = await retrieveExecution(organizationId, executionId)
  if (execution.error) return execution
  if (
    execution.data.status !== 'running' ||
    execution.data.harnessSessionId !== session.id
  ) {
    await repository.recordPresenceFailure(
      tenant.data.id,
      session.id,
      'execution-ended',
      BigInt(nowUnixSeconds())
    )
    return {
      data: null,
      error: getError(
        execution.data.status !== 'running' &&
          execution.data.status !== 'queued'
          ? 'projects/execution-terminal'
          : 'projects/execution-session-invalid'
      ),
    }
  }
  const observedAt = nowUnixSeconds()
  const renewed = await repository.renewPresence(
    tenant.data.id,
    session.id,
    expected,
    BigInt(observedAt)
  )
  if (renewed === 0) {
    const current = await retrieveExecution(organizationId, executionId)
    if (current.error) return current
    const run = await retrieveRun(organizationId, current.data.runId)
    if (run.error) return run
    if (
      (current.data.status !== 'running' && current.data.status !== 'queued') ||
      isTerminalRunStatus(run.data.status)
    )
      return { data: null, error: getError('projects/execution-terminal') }
    const latest = await repository.retrieveSession(tenant.data.id, sessionId)
    const persisted = latest?.metadata?.leaseObservedAt
    if (
      latest?.metadata?.leaseTokenHash !== expected ||
      typeof persisted !== 'number'
    )
      return {
        data: null,
        error: getError('projects/execution-session-invalid'),
      }
    return { data: { observedAt: persisted }, error: null }
  }
  return { data: { observedAt }, error: null }
}

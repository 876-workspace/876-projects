import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { resolveEnabledTenant, retrieveExecution } from '../delivery/index.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as repository from './harness-session.repository.js'

const hash = (token: string) => createHash('sha256').update(token).digest('hex')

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
    session.status !== 'active' ||
    execution.data.status !== 'running' ||
    execution.data.harnessSessionId !== session.id
  )
    return { data: null, error: getError('projects/execution-session-invalid') }
  const token = randomBytes(32).toString('hex')
  const timestamp = BigInt(nowUnixSeconds())
  await repository.touchSession(session.id, {
    metadata: {
      ...session.metadata,
      presenceMode: 'process-lease',
      leaseTokenHash: hash(token),
      leaseObservedAt: Number(timestamp),
    },
    lastSeenAt: timestamp,
    updatedAt: timestamp,
  })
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
  )
    return { data: null, error: getError('projects/execution-session-invalid') }
  const observedAt = nowUnixSeconds()
  await repository.renewPresence(
    tenant.data.id,
    session.id,
    expected,
    BigInt(observedAt)
  )
  return { data: { observedAt }, error: null }
}

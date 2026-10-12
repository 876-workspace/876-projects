import { createHash, randomBytes } from 'node:crypto'

import { ROLE_CAPABILITIES } from '@876/projects/agent-authority'
import type {
  DelegationToken,
  DelegationTokenClaims,
} from '@876/projects/contracts'

import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as repository from './delivery.repository.js'
import { isTerminalExecutionStatus } from './delivery.lifecycle.js'
import {
  resolveEnabledTenant,
  resolveRun,
  type ServiceResult,
} from './delivery.service.js'

export const DELEGATION_TOKEN_PREFIX = 'pjdt_'
const DEFAULT_DELEGATION_TTL_SECONDS = 4 * 3600

export function hashDelegationToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex')
}

function issueInput(input: {
  ttlSeconds?: number | null
  capabilities?: string[] | null
  createdByExecutionId?: string | null
}) {
  return {
    ttlSeconds: input.ttlSeconds ?? DEFAULT_DELEGATION_TTL_SECONDS,
    capabilities: input.capabilities ?? null,
    createdByExecutionId: input.createdByExecutionId ?? null,
  }
}

export async function issueDelegationToken(
  organizationId: string,
  executionId: string,
  rawInput: {
    ttlSeconds?: number | null
    capabilities?: string[] | null
    createdByExecutionId?: string | null
  }
): Promise<ServiceResult<DelegationToken>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) return tenantResolution
  const tenantId = tenantResolution.data.id
  const execution = await repository.retrieveExecution(tenantId, executionId)
  if (!execution)
    return { data: null, error: getError('projects/agent-execution-not-found') }
  if (isTerminalExecutionStatus(execution.status))
    return {
      data: null,
      error: getError('projects/delegation-execution-terminal'),
    }
  const run = await resolveRun(tenantId, execution.runId)
  if (run.error !== null) return run
  const input = issueInput(rawInput)
  if (input.capabilities) {
    const workerSet = new Set<string>(ROLE_CAPABILITIES.worker)
    if (input.capabilities.some((capability) => !workerSet.has(capability)))
      return {
        data: null,
        error: getError('projects/delegation-capability-invalid'),
      }
  }
  if (input.createdByExecutionId) {
    const creator = await repository.retrieveExecution(
      tenantId,
      input.createdByExecutionId
    )
    if (!creator || creator.runId !== execution.runId)
      return {
        data: null,
        error: getError('projects/agent-execution-not-found'),
      }
  }
  const rawToken =
    DELEGATION_TOKEN_PREFIX + randomBytes(32).toString('base64url')
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.createDelegationToken({
    id: generateId('delegationToken'),
    tenantId,
    executionId: execution.id,
    runId: execution.runId,
    projectId: run.data.projectId,
    issueIds: [run.data.issueId],
    capabilities: input.capabilities,
    tokenHash: hashDelegationToken(rawToken),
    createdByExecutionId: input.createdByExecutionId,
    expiresAt: timestamp + BigInt(input.ttlSeconds),
    createdAt: timestamp,
  })
  return {
    data: {
      object: 'projects.delegation-token',
      id: row.id,
      tenantId,
      executionId: row.executionId,
      runId: row.runId,
      token: rawToken,
      expiresAt: fromDbUnixSeconds(row.expiresAt),
      createdAt: fromDbUnixSeconds(row.createdAt),
    },
    error: null,
  }
}

export async function verifyDelegationToken(
  organizationId: string,
  rawToken: string
): Promise<ServiceResult<DelegationTokenClaims>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) return tenantResolution
  const tenantId = tenantResolution.data.id
  const invalid = {
    data: null,
    error: getError('projects/delegation-token-invalid'),
  }
  const row = await repository.retrieveDelegationTokenByHash(
    tenantId,
    hashDelegationToken(rawToken)
  )
  if (!row || row.revokedAt !== null) return invalid
  if (row.expiresAt <= toDbUnixSeconds(nowUnixSeconds())) return invalid
  const execution = await repository.retrieveExecution(
    tenantId,
    row.executionId
  )
  if (!execution || isTerminalExecutionStatus(execution.status)) return invalid
  return {
    data: {
      object: 'projects.delegation-claims',
      executionId: row.executionId,
      parentExecutionId: execution.parentExecutionId,
      projectId: row.projectId,
      runId: row.runId,
      issueIds: (row.issueIds ?? []) as string[],
      capabilities: (row.capabilities ?? null) as string[] | null,
      expiresAt: fromDbUnixSeconds(row.expiresAt),
    },
    error: null,
  }
}

export async function revokeDelegationToken(
  organizationId: string,
  tokenId: string
): Promise<ServiceResult<{ revoked: boolean }>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) return tenantResolution
  const row = await repository.revokeDelegationToken(
    tenantResolution.data.id,
    tokenId,
    toDbUnixSeconds(nowUnixSeconds())
  )
  if (!row)
    return {
      data: null,
      error: getError('projects/delegation-token-not-found'),
    }
  return { data: { revoked: true }, error: null }
}

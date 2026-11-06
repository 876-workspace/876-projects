import { randomBytes } from 'node:crypto'
import { ROLE_CAPABILITIES } from '@876/projects/agent-authority'
import type { DelegationTokenClaims } from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { hashDelegationToken } from './delivery.delegation-service.js'
import { createExecution } from './delivery.execution-service.js'
import * as repository from './delivery.repository.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import type { PrepareDelegationBody } from './delivery.schemas.js'

const CLAIM_TTL_SECONDS = 300

export async function prepareDelegation(
  organizationId: string,
  runId: string,
  input: PrepareDelegationBody,
  caller: DelegationTokenClaims | null
): Promise<
  ServiceResult<{
    executionId: string
    runId: string
    taskId: string
    briefId: string
    issueId: string
    claim: string
    claimExpiresAt: number
    runtimeRequirements: {
      harness: string
      model: string | null
      effort: string | null
      role: string
      access: 'standard' | 'trusted'
      projectsMcp: true
    }
  }>
> {
  if (!input.hostSupportsMcp)
    return {
      data: null,
      error: getError('projects/delegation-mcp-unavailable'),
    }
  if (
    caller &&
    (caller.executionId !== input.parentExecutionId ||
      caller.runId !== runId ||
      !caller.tokenId)
  )
    return { data: null, error: getError('projects/forbidden') }
  const role = input.role === 'orchestrator' ? 'orchestrator' : 'worker'
  const maximum = ROLE_CAPABILITIES[role]
  const callerCapabilities =
    caller?.capabilities ??
    (caller
      ? ROLE_CAPABILITIES[
          caller.scopeRole === 'orchestrator' && (caller.scopeVersion ?? 1) >= 2
            ? 'orchestrator'
            : 'worker'
        ]
      : maximum)
  const allowed = maximum.filter((capability) =>
    callerCapabilities.includes(capability)
  )
  const requested = input.capabilities ?? allowed
  if (requested.some((capability) => !allowed.includes(capability as never)))
    return {
      data: null,
      error: getError('projects/delegation-capability-invalid'),
    }
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const created = await createExecution(
    organizationId,
    runId,
    {
      parentExecutionId: input.parentExecutionId,
      taskId: input.taskId,
      briefId: input.briefId,
      issueId: input.issueId,
      role: input.role,
      harnessKey: input.harness,
      rawModelIdentifier: input.model ?? null,
      rawReasoningEffort: input.effort ?? null,
      sourceRef: input.sourceRef,
      sessionTitle: input.sessionTitle,
    },
    {
      exclusiveTask: true,
      launchProvenance: {
        launchSource: 'delegation-prepare',
        requestedHarness: input.requestedHarness ?? input.harness,
        resolvedHarness: null,
        requestedModel: input.requestedModel ?? input.model ?? null,
        resolvedModel: null,
        requestedEffort: input.effort ?? null,
        resolvedEffort: null,
        requestedAccess: input.access,
        resolvedAccess: null,
      },
    }
  )
  if (created.error) return created
  const claim = `pjdc_${randomBytes(32).toString('base64url')}`
  const claimExpiresAt = nowUnixSeconds() + CLAIM_TTL_SECONDS
  const saved = await repository.replaceDelegationClaim({
    tokenHash: hashDelegationToken(claim),
    tenantId: tenant.data.id,
    runId,
    executionId: created.data.id,
    createdByExecutionId: input.parentExecutionId,
    creatorTokenId: caller?.tokenId ?? null,
    capabilities: requested,
    expiresAt: toDbUnixSeconds(claimExpiresAt),
  })
  if (!saved)
    return {
      data: null,
      error: getError('projects/invalid-execution-transition'),
    }
  return {
    data: {
      executionId: created.data.id,
      runId,
      taskId: input.taskId,
      briefId: input.briefId,
      issueId: created.data.assignedIssueId ?? input.issueId,
      claim,
      claimExpiresAt,
      runtimeRequirements: {
        harness: input.harness,
        model: input.model ?? null,
        effort: input.effort ?? null,
        role: input.role,
        access: input.access,
        projectsMcp: true,
      },
    },
    error: null,
  }
}

export async function exchangeDelegationClaim(
  organizationId: string,
  claim: string
): Promise<
  ServiceResult<{
    tokenId: string
    token: string
    executionId: string
    runId: string
    expiresAt: number
  }>
> {
  if (!claim.startsWith('pjdc_'))
    return { data: null, error: getError('projects/delegation-token-invalid') }
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const now = nowUnixSeconds()
  const token = `pjdt_${randomBytes(32).toString('base64url')}`
  const row = await repository.exchangeDelegationClaim({
    tenantId: tenant.data.id,
    claimHash: hashDelegationToken(claim),
    tokenId: generateId('delegationToken'),
    tokenHash: hashDelegationToken(token),
    eventId: generateId('deliveryEvent'),
    now: toDbUnixSeconds(now),
    expiresAt: toDbUnixSeconds(now + 7200),
  })
  if (!row)
    return { data: null, error: getError('projects/delegation-token-invalid') }
  return {
    data: {
      tokenId: row.id,
      token,
      executionId: row.executionId,
      runId: row.runId,
      expiresAt: Number(row.expiresAt),
    },
    error: null,
  }
}

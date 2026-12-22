import { createHash, randomBytes } from 'node:crypto'

import {
  AGENT_CAPABILITIES,
  ROLE_CAPABILITIES,
} from '@876/projects/agent-authority'
import type {
  DelegationToken,
  DelegationTokenClaims,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as repository from './delivery.repository.js'
import { recordDeliveryEvent } from './delivery.event-write.js'
import { retrieve as retrieveIssue } from '../issues/index.js'
import {
  evaluateLauncherProjectCeiling,
  type KnowledgeActor,
} from '../software/project-access.js'
import { resumeLostExecution } from './delivery.execution-sweep.js'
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
  additionalCapabilities?: string[]
  briefId?: string | null
  phaseId?: string | null
  createdByExecutionId?: string | null
  sourceRef?: string | null
}) {
  return {
    ttlSeconds: input.ttlSeconds ?? DEFAULT_DELEGATION_TTL_SECONDS,
    capabilities: input.capabilities ?? null,
    additionalCapabilities: input.additionalCapabilities ?? [],
    briefId: input.briefId ?? null,
    phaseId: input.phaseId ?? null,
    createdByExecutionId: input.createdByExecutionId ?? null,
    sourceRef: input.sourceRef ?? null,
  }
}

function isWriteAgentCapability(capability: string): boolean {
  return !capability.endsWith('.read') && capability !== 'docs.search'
}

export async function issueDelegationToken(
  organizationId: string,
  executionId: string,
  rawInput: {
    ttlSeconds?: number | null
    capabilities?: string[] | null
    additionalCapabilities?: string[]
    briefId?: string | null
    phaseId?: string | null
    createdByExecutionId?: string | null
    sourceRef?: string | null
  },
  options?: { launcher?: KnowledgeActor | null }
): Promise<ServiceResult<DelegationToken>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) return tenantResolution
  const tenantId = tenantResolution.data.id
  const execution = await repository.retrieveExecution(tenantId, executionId)
  if (!execution)
    return { data: null, error: getError('projects/execution-not-found') }
  if (isTerminalExecutionStatus(execution.status))
    return {
      data: null,
      error: getError('projects/delegation-execution-terminal'),
    }
  const run = await resolveRun(tenantId, execution.runId)
  if (run.error !== null) return run
  const input = issueInput(rawInput)
  const scopeRole =
    execution.role === 'orchestrator' ? 'orchestrator' : 'worker'
  const roleCapabilities = ROLE_CAPABILITIES[scopeRole]
  const knownCapabilities = new Set<string>(AGENT_CAPABILITIES)
  const requested = [
    ...(input.capabilities ?? []),
    ...input.additionalCapabilities,
  ]
  if (requested.some((capability) => !knownCapabilities.has(capability)))
    return {
      data: null,
      error: getError('projects/delegation-capability-invalid'),
    }
  let creator: Awaited<ReturnType<typeof repository.retrieveExecution>> = null
  if (input.createdByExecutionId) {
    creator = await repository.retrieveExecution(
      tenantId,
      input.createdByExecutionId
    )
    // Lineage, not Run membership (D09): a Brief in another Run places the
    // child there while its parent stays on its own Run.
    if (!creator || execution.parentExecutionId !== creator.id)
      return {
        data: null,
        error: getError('projects/execution-not-found'),
      }
  }
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  // Nested narrowing (§20.2): a token minted through a creator execution
  // must never exceed what the creator itself may do. When the creator
  // holds live tokens with explicit capabilities the child request must be
  // a subset of their union. Defaults clamp to that union before adding
  // capabilities requested explicitly by the launcher.
  let capabilities = input.capabilities
  let nestedNarrowed = false
  if (creator) {
    const creatorGrants = await repository.listLiveDelegationTokensByExecution(
      tenantId,
      creator.id,
      timestamp
    )
    if (
      isTerminalExecutionStatus(creator.status) ||
      creator.finishedAt != null ||
      creator.sessionOutcome != null
    ) {
      const endedStatus = creator.sessionOutcome ?? creator.status
      const message = `Launcher session ${creator.id} has ended (${endedStatus}) and can no longer delegate. Start a new session before delegating.`
      return {
        data: null,
        error: getError('projects/delegation-execution-terminal', {
          param: 'createdByExecutionId',
          message,
          description: message,
        }),
      }
    }
    if (creator.parentExecutionId && creatorGrants.length === 0)
      return {
        data: null,
        error: getError('projects/delegation-capability-invalid'),
      }
    const assignedIssueId = execution.assignedIssueId ?? run.data.issueId
    const ancestry = new Set([assignedIssueId])
    if (creatorGrants.some((grant) => grant.scopeRole === 'orchestrator')) {
      let next: string | null = assignedIssueId
      while (next) {
        const issue = await retrieveIssue(organizationId, next)
        if (issue.error || issue.data.projectId !== run.data.projectId) break
        const parent: string | null = issue.data.parentIssueId
        if (!parent || ancestry.has(parent)) break
        ancestry.add(parent)
        next = parent
      }
    }
    const applicableGrants = creatorGrants.filter(
      (grant) =>
        grant.projectId === run.data.projectId &&
        Array.isArray(grant.issueIds) &&
        grant.issueIds.some(
          (issueId: unknown) =>
            typeof issueId === 'string' &&
            (issueId === assignedIssueId ||
              (grant.scopeRole === 'orchestrator' && ancestry.has(issueId)))
        )
    )
    if (creatorGrants.length > 0 && applicableGrants.length === 0)
      return {
        data: null,
        error: getError('projects/delegation-capability-invalid'),
      }
    if (
      scopeRole === 'orchestrator' &&
      (creatorGrants.length > 0
        ? !applicableGrants.some((grant) => grant.scopeRole === 'orchestrator')
        : creator.role !== 'orchestrator')
    )
      return {
        data: null,
        error: getError('projects/delegation-capability-invalid'),
      }
    if (applicableGrants.length > 0 || creator.role !== 'orchestrator') {
      const union = new Set<string>(
        applicableGrants.length === 0
          ? ROLE_CAPABILITIES.worker
          : applicableGrants.flatMap((grant) =>
              Array.isArray(grant.capabilities)
                ? (grant.capabilities as string[])
                : [
                    ...ROLE_CAPABILITIES[
                      grant.scopeRole === 'orchestrator'
                        ? 'orchestrator'
                        : 'worker'
                    ],
                  ]
            )
      )
      if (requested.some((capability) => !union.has(capability)))
        return {
          data: null,
          error: getError('projects/delegation-capability-invalid'),
        }
      if (capabilities === null) {
        const narrowed = roleCapabilities.filter((capability) =>
          union.has(capability)
        )
        nestedNarrowed = narrowed.length < roleCapabilities.length
        if (nestedNarrowed || applicableGrants.length > 0)
          capabilities = narrowed
      }
    }
  }
  if (input.additionalCapabilities.length > 0)
    capabilities = [
      ...new Set([
        ...(capabilities ?? roleCapabilities),
        ...input.additionalCapabilities,
      ]),
    ]
  // Agent authority inheritance: an agent token can never exceed the live
  // project authority of the person or Run that launched it.
  const effectiveCapabilities = capabilities ?? [...roleCapabilities]
  if (scopeRole === 'worker' && execution.briefId) {
    const brief = await repository.retrieveBrief(tenantId, execution.briefId)
    if (brief?.kind === 'documentation') {
      const message = !brief.scopePaths?.length
        ? 'Documentation Briefs need source paths in scopePaths; for a task launch pass --scope <path>.'
        : !effectiveCapabilities.includes('documentation.propose') &&
            !effectiveCapabilities.includes('documentation.manage')
          ? 'This documentation Brief needs the capability documentation.propose (or documentation.manage), and the launch grants neither; launch with --grant documentation.propose and an authorized launcher.'
          : null
      if (message)
        return {
          data: null,
          error: getError('projects/invalid-request', {
            message,
            description: message,
          }),
        }
    }
  }
  const wantsWrite = effectiveCapabilities.some(isWriteAgentCapability)
  const ceilings: Array<KnowledgeActor | { userId: string }> = []
  if (options?.launcher) ceilings.push(options.launcher)
  if (run.data.createdByUserId)
    ceilings.push({ userId: run.data.createdByUserId })
  for (const ceilingActor of ceilings) {
    const readDecision = await evaluateLauncherProjectCeiling(
      organizationId,
      tenantId,
      run.data.projectId,
      ceilingActor,
      'read'
    )
    if (!readDecision.allowed) {
      return { data: null, error: readDecision.error }
    }
    if (wantsWrite) {
      const writeDecision = await evaluateLauncherProjectCeiling(
        organizationId,
        tenantId,
        run.data.projectId,
        ceilingActor,
        'write'
      )
      if (!writeDecision.allowed) {
        return { data: null, error: writeDecision.error }
      }
    }
  }
  // Retry safety: only the token hash is stored, so a lost issuance response
  // can never be replayed with the same raw token. Instead a repeated
  // sourceRef rotates — the previous token is revoked and a fresh one is
  // minted — leaving no orphaned live credential behind.
  let rotatedTokenId: string | null = null
  if (input.sourceRef) {
    const prior = await repository.retrieveDelegationTokenBySourceRef(
      tenantId,
      input.sourceRef
    )
    if (prior && prior.executionId !== execution.id) {
      return {
        data: null,
        error: getError('projects/delegation-source-conflict'),
      }
    }
    if (prior) {
      if (prior.revokedAt === null) {
        await repository.revokeDelegationToken(tenantId, prior.id, timestamp)
        rotatedTokenId = prior.id
      }
      await repository.releaseDelegationTokenSourceRef(tenantId, prior.id)
    }
  }
  // Validate optional Brief / Phase scope on the grant (B1).
  let effectiveBriefId: string | null = execution.briefId ?? null
  // Only the phase the caller named is stored. A phase derived from the Brief
  // is never persisted: it would turn a Brief grant into a phase grant if the
  // Brief row later went away (R3-S1).
  let scopeBrief: { id: string; phaseId?: string | null } | null = null
  if (input.briefId !== null) {
    if (execution.briefId && input.briefId !== execution.briefId) {
      return {
        data: null,
        error: getError('projects/delegation-capability-invalid'),
      }
    }
    const targetBrief = await repository.retrieveBrief(tenantId, input.briefId)
    if (!targetBrief) {
      return { data: null, error: getError('projects/brief-not-found') }
    }
    let briefInProject = targetBrief.runId === execution.runId
    if (!briefInProject && targetBrief.phaseId) {
      const briefPhase = await repository.retrievePlanPhase(
        tenantId,
        targetBrief.phaseId
      )
      briefInProject =
        briefPhase !== null && briefPhase.projectId === run.data.projectId
    }
    if (!briefInProject) {
      return {
        data: null,
        error: getError('projects/delegation-capability-invalid'),
      }
    }
    effectiveBriefId = targetBrief.id
    scopeBrief = targetBrief
  } else if (execution.briefId) {
    scopeBrief = await repository.retrieveBrief(tenantId, execution.briefId)
  }
  let effectivePhaseId: string | null = null
  if (input.phaseId !== null) {
    const phase = await repository.retrievePlanPhase(tenantId, input.phaseId)
    if (!phase || phase.projectId !== run.data.projectId) {
      return {
        data: null,
        error: getError('projects/delegation-capability-invalid'),
      }
    }
    // A phase named next to a Brief (the call's or the Execution's) must be
    // that Brief's own phase (R3-N1).
    if (scopeBrief && (scopeBrief.phaseId ?? null) !== phase.id) {
      return {
        data: null,
        error: getError('projects/delegation-capability-invalid'),
      }
    }
    effectivePhaseId = phase.id
  }
  // A worker reads the Issues its Brief's phase lists and the Run's own Issue
  // without an access request. Read only: writes stay on the assigned Issue.
  const ownIssueId = execution.assignedIssueId ?? run.data.issueId
  const readIssueIds = [
    ...new Set([
      run.data.issueId,
      ...(effectiveBriefId
        ? await repository.listBriefPhaseIssueIds(tenantId, effectiveBriefId)
        : []),
    ]),
  ].filter((issueId) => issueId !== ownIssueId)
  const rawToken =
    DELEGATION_TOKEN_PREFIX + randomBytes(32).toString('base64url')
  let row: Awaited<ReturnType<typeof repository.createDelegationToken>>
  try {
    row = await repository.createDelegationToken({
      id: generateId('delegationToken'),
      tenantId,
      executionId: execution.id,
      runId: execution.runId,
      projectId: run.data.projectId,
      briefId: effectiveBriefId,
      phaseId: effectivePhaseId,
      issueIds: [ownIssueId],
      readIssueIds,
      capabilities,
      scopeRole,
      tokenHash: hashDelegationToken(rawToken),
      createdByExecutionId: input.createdByExecutionId,
      sourceRef: input.sourceRef,
      expiresAt: timestamp + BigInt(input.ttlSeconds),
      createdAt: timestamp,
    })
  } catch (error) {
    // Lost race on the sourceRef unique key: the winner owns this reference.
    // Revoke-then-retry once converges both callers onto a single live token.
    if (!input.sourceRef || (error as { code?: unknown }).code !== 'P2002')
      throw error
    const winner = await repository.retrieveDelegationTokenBySourceRef(
      tenantId,
      input.sourceRef
    )
    if (!winner || winner.executionId !== execution.id) {
      return {
        data: null,
        error: getError('projects/delegation-source-conflict'),
      }
    }
    if (winner.revokedAt === null) {
      await repository.revokeDelegationToken(tenantId, winner.id, timestamp)
      rotatedTokenId = winner.id
    }
    await repository.releaseDelegationTokenSourceRef(tenantId, winner.id)
    row = await repository.createDelegationToken({
      id: generateId('delegationToken'),
      tenantId,
      executionId: execution.id,
      runId: execution.runId,
      projectId: run.data.projectId,
      briefId: effectiveBriefId,
      phaseId: effectivePhaseId,
      issueIds: [ownIssueId],
      readIssueIds,
      capabilities,
      scopeRole,
      tokenHash: hashDelegationToken(rawToken),
      createdByExecutionId: input.createdByExecutionId,
      sourceRef: input.sourceRef,
      expiresAt: timestamp + BigInt(input.ttlSeconds),
      createdAt: timestamp,
    })
  }
  await recordDeliveryEvent(tenantId, {
    projectId: run.data.projectId,
    issueId: run.data.issueId,
    runId: execution.runId,
    subjectType: 'delegation-token',
    subjectId: row.id,
    executionId: execution.id,
    eventType: rotatedTokenId
      ? 'delegation-token.rotated'
      : 'delegation-token.issued',
    actorType: input.createdByExecutionId ? 'execution' : 'system',
    actorExecutionId: input.createdByExecutionId,
    metadata: {
      ...(rotatedTokenId ? { rotatedTokenId } : {}),
      ...(capabilities ? { capabilityCount: capabilities.length } : {}),
      ...(nestedNarrowed ? { nestedNarrowed } : {}),
    },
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
  let execution = await repository.retrieveExecution(
    tenantId,
    row.executionId
  )
  // A worker that was only marked lost is the same worker when it calls again.
  if (
    execution?.terminationReason?.startsWith('lost') &&
    (await resumeLostExecution(
      prisma,
      tenantId,
      row.executionId,
      toDbUnixSeconds(nowUnixSeconds())
    ))
  )
    execution = await repository.retrieveExecution(tenantId, row.executionId)
  if (!execution || isTerminalExecutionStatus(execution.status)) return invalid
  const brief = execution.briefId
    ? await repository.retrieveBrief(tenantId, execution.briefId)
    : null
  const run = await resolveRun(tenantId, row.runId)
  const launchedByUserId =
    run && run.error === null ? (run.data.createdByUserId ?? null) : null
  const grantedBriefId = execution.briefId ?? row.briefId ?? null
  // When the Execution is bound to a Brief, that Brief's own phase is
  // authoritative so a stale or mismatched token phaseId is never returned (R3-N1).
  const grantedPhaseId = brief ? brief.phaseId : (row.phaseId ?? null)
  return {
    data: {
      object: 'projects.delegation-claims',
      executionId: row.executionId,
      parentExecutionId: execution.parentExecutionId,
      projectId: row.projectId,
      runId: row.runId,
      ...(grantedBriefId !== null ? { briefId: grantedBriefId } : {}),
      ...(grantedPhaseId !== null ? { phaseId: grantedPhaseId } : {}),
      ...(launchedByUserId !== null ? { launchedByUserId } : {}),
      issueIds: (row.issueIds ?? []) as string[],
      readIssueIds: (row.readIssueIds ?? []) as string[],
      extraIssueGrants: (row.extraIssueGrants ?? []) as {
        issueId: string
        capability: string
      }[],
      tokenId: row.id,
      capabilities: (row.capabilities ?? null) as string[] | null,
      scopeRole: row.scopeRole === 'orchestrator' ? 'orchestrator' : 'worker',
      ...(brief
        ? {
            briefKind: brief.kind,
            briefScopePaths: brief.scopePaths ?? [],
            briefForbiddenPaths: brief.forbiddenPaths ?? [],
          }
        : {}),
      expiresAt: fromDbUnixSeconds(row.expiresAt),
    },
    error: null,
  }
}

export async function delegationTokenOwnedByParent(
  organizationId: string,
  tokenId: string,
  parentExecutionId: string,
  runId: string
): Promise<boolean> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return false
  const token = await repository.retrieveDelegationTokenById(
    tenant.data.id,
    tokenId
  )
  if (
    !token ||
    token.createdByExecutionId !== parentExecutionId ||
    token.runId !== runId
  )
    return false
  const child = await repository.retrieveExecution(
    tenant.data.id,
    token.executionId
  )
  return (
    !!child &&
    child.parentExecutionId === parentExecutionId &&
    child.runId === runId
  )
}

export async function revokeDelegationToken(
  organizationId: string,
  tokenId: string
): Promise<ServiceResult<{ revoked: boolean }>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) return tenantResolution
  const tenantId = tenantResolution.data.id
  const row = await repository.revokeDelegationToken(
    tenantId,
    tokenId,
    toDbUnixSeconds(nowUnixSeconds())
  )
  if (!row)
    return {
      data: null,
      error: getError('projects/delegation-token-not-found'),
    }
  const issueIds = (row.issueIds ?? []) as string[]
  await recordDeliveryEvent(tenantId, {
    projectId: row.projectId,
    issueId: issueIds[0] ?? row.runId,
    runId: row.runId,
    subjectType: 'delegation-token',
    subjectId: row.id,
    executionId: row.executionId,
    eventType: 'delegation-token.revoked',
    actorType: 'system',
  })
  return { data: { revoked: true }, error: null }
}

export async function refreshDelegationToken(
  organizationId: string,
  tokenId: string,
  input: { parentExecutionId: string; ttlSeconds: number }
): Promise<ServiceResult<{ expiresAt: number }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const now = nowUnixSeconds()
  const row = await repository.refreshDelegationToken(
    tenant.data.id,
    tokenId,
    input.parentExecutionId,
    toDbUnixSeconds(now),
    toDbUnixSeconds(now + input.ttlSeconds)
  )
  return row
    ? { data: { expiresAt: fromDbUnixSeconds(row.expiresAt) }, error: null }
    : { data: null, error: getError('projects/delegation-token-invalid') }
}

export async function purgeExpiredDelegationTokens(
  organizationId: string,
  nowSeconds: number = nowUnixSeconds()
): Promise<ServiceResult<{ purged: number }>> {
  const tenantResolution = await resolveEnabledTenant(organizationId)
  if (tenantResolution.error !== null) return tenantResolution
  const purged = await repository.purgeExpiredDelegationTokens(
    tenantResolution.data.id,
    toDbUnixSeconds(nowSeconds)
  )
  return { data: { purged }, error: null }
}

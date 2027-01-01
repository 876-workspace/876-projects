import { z } from 'zod'
import { getError } from '../../http/errors.js'
import { withErrorField, type ServiceResult } from '../../http/result.js'
import { DEFECT_CLAIM_FINDINGS } from '@876/projects'

import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { resolveEnabledTenant } from '../delivery/index.js'
import { resolveIssueClaimDefaults } from '../agent-sessions/agent-session.issue-scope.js'
import { claimOrCreateDefect } from './issue-claim.defect.js'
import {
  checkAndExtendPath,
  claimsVersion,
  loadPathHolders,
} from './issue-claim.pathcheck.js'
import {
  claimRefusal,
  ClaimRefusedError,
  locateClaims,
} from './issue-claim.service.js'
import {
  redactHolder,
  type PathIndex,
  type PathVerdict,
} from '@876/projects/path-claims'

const text = (max: number) => z.string().trim().min(1).max(max)

export const claimOrCreateSchema = z.strictObject({
  /** The caller's own session; the claim is held by it. */
  sessionId: text(200),
  projectId: text(200).optional(),
  projectKey: text(200).optional(),
  fingerprint: z.string().regex(/^df\d+:[0-9a-f]{12}$/),
  /** The readable normalized parts, kept on the fingerprint row. */
  normalized: text(1000),
  title: text(300),
  finding: z.enum(DEFECT_CLAIM_FINDINGS),
  scope: z.array(text(500)).max(200).default([]),
  evidence: text(4000),
  join: z.boolean().optional(),
  repository: text(300).optional(),
  branch: text(300).optional(),
  machineId: text(200).optional(),
  accountLabel: text(200).optional(),
  /** Shown to teammates as the holder name. */
  holderName: text(200).optional(),
})
export type ClaimOrCreateInput = z.infer<typeof claimOrCreateSchema>

export const pathCheckSchema = z.strictObject({
  /** Repository-relative path being edited. */
  path: text(1000),
  repository: text(300),
  branch: text(300).optional(),
  machineId: text(200).optional(),
  /** Hash of the caller's checkout path. */
  checkout: text(200).optional(),
})
export type PathCheckInput = z.infer<typeof pathCheckSchema>

export const claimLocationSchema = z.strictObject({
  repository: text(300),
  branch: text(300).optional(),
  machineId: text(200).optional(),
})
export type ClaimLocationInput = z.infer<typeof claimLocationSchema>

export type ClaimOrCreateResult =
  | {
      outcome: 'created' | 'claimed'
      issue: { id: string; identifier: string }
      claimId: string
      /** `claimed PROJ-12`, ready to print. */
      line: string
    }
  | {
      outcome: 'not_recorded'
      issue: null
      claimId: null
      line: string
    }

const now = () => BigInt(Math.floor(Date.now() / 1000))
const transaction = <T>(work: (tx: Prisma.TransactionClient) => Promise<T>) =>
  prisma.$transaction(work, { maxWait: 2_000, timeout: 15_000 })

export async function claimOrCreate(
  organizationId: string,
  input: ClaimOrCreateInput,
  actorUserId: string | null
): Promise<ServiceResult<ClaimOrCreateResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error)
    return { data: null, error: withErrorField(tenant.error, 'organizationId') }
  const tenantId = tenant.data.id
  const lookups = await resolveIssueClaimDefaults(tenantId, {
    ...(input.projectId ? { projectId: input.projectId } : {}),
    ...(input.projectKey ? { projectKey: input.projectKey } : {}),
  })
  if (!lookups.project)
    return {
      data: null,
      error: getError('projects/project-not-found', {
        param: input.projectId ? 'projectId' : 'projectKey',
      }),
    }
  if (!lookups.state || !lookups.type)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: 'The Project has no default workflow state or work item type.',
      }),
    }
  const project = lookups.project
  const create = { state: lookups.state, type: lookups.type }
  try {
    const outcome = await transaction(async (tx) => {
      const execution = await tx.execution.findFirst({
        where: { tenantId, id: input.sessionId },
        select: { runId: true, parentExecutionId: true, harnessKey: true },
      })
      if (!execution) return 'session-not-found' as const
      return claimOrCreateDefect(tx, {
        organizationId,
        tenantId,
        projectId: project.id,
        finding: input.finding,
        fingerprint: { hash: input.fingerprint, normalized: input.normalized },
        title: input.title,
        evidence: input.evidence,
        create,
        runId: execution.runId,
        executionId: input.sessionId,
        parentExecutionId: execution.parentExecutionId,
        harnessKey: execution.harnessKey,
        accountLabel: input.accountLabel ?? null,
        ownerUserId: actorUserId,
        ownerName: input.holderName ?? null,
        machineId: input.machineId ?? null,
        scopePaths: input.scope,
        repository: input.repository ?? null,
        branch: input.branch ?? null,
        join: input.join ?? false,
        timestamp: now(),
      })
    })
    if (outcome === 'session-not-found')
      return {
        data: null,
        error: getError('agent-sessions/not-found', { param: 'sessionId' }),
      }
    if (outcome.outcome === 'refused') {
      const refused: ClaimRefusedError = outcome.error
      return {
        data: null,
        error: getError(refused.code, {
          ...refused.options,
          details: { ...refused.options.details, issue: outcome.issue },
        }),
      }
    }
    if (outcome.outcome === 'not_recorded') {
      return {
        data: {
          outcome: 'not_recorded',
          issue: null,
          claimId: null,
          line: outcome.line,
        },
        error: null,
      }
    }
    return {
      data: {
        outcome: outcome.outcome,
        issue: outcome.issue,
        claimId: outcome.claimId,
        line: `${outcome.outcome === 'created' ? 'created and claimed' : 'claimed'} ${outcome.issue.identifier}`,
      },
      error: null,
    }
  } catch (error) {
    const refusal = claimRefusal(error)
    if (refusal) return { data: null, error: refusal }
    throw error
  }
}

/** Adds repository, branch and machine to the claims a session holds. */
export async function claimLocation(
  organizationId: string,
  sessionId: string,
  input: ClaimLocationInput
): Promise<ServiceResult<{ claims: number }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error)
    return { data: null, error: withErrorField(tenant.error, 'organizationId') }
  try {
    const claims = await transaction((tx) =>
      locateClaims(tx, {
        tenantId: tenant.data.id,
        executionId: sessionId,
        repository: input.repository,
        branch: input.branch ?? null,
        machineId: input.machineId ?? null,
        timestamp: now(),
      })
    )
    return { data: { claims }, error: null }
  } catch (error) {
    const refusal = claimRefusal(error)
    if (refusal) return { data: null, error: refusal }
    throw error
  }
}

export type PathCheckResult = Pick<PathVerdict, 'decision' | 'line' | 'holder' | 'warnings'>

/** The synchronous server call behind `extend`: once per session per path. */
export async function pathCheck(
  organizationId: string,
  sessionId: string,
  input: PathCheckInput,
  actorUserId: string | null,
  readableProjectIds?: ReadonlySet<string>
): Promise<ServiceResult<PathCheckResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error)
    return { data: null, error: withErrorField(tenant.error, 'organizationId') }
  const verdict = await transaction((tx) =>
    checkAndExtendPath(tx, {
      tenantId: tenant.data.id,
      repository: input.repository,
      branch: input.branch ?? null,
      path: input.path,
      executionId: sessionId,
      userId: actorUserId,
      machineId: input.machineId ?? null,
      checkout: input.checkout ?? null,
      timestamp: now(),
      ...(readableProjectIds ? { readableProjectIds } : {}),
    })
  )
  return {
    data: {
      decision: verdict.decision,
      line: verdict.line,
      holder: verdict.holder,
      warnings: verdict.warnings,
    },
    error: null,
  }
}

/** The daemon's local path index for one user: everything that user may see, redacted for them. */
export async function pathIndex(
  organizationId: string,
  actorUserId: string | null,
  readableProjectIds?: ReadonlySet<string>
): Promise<ServiceResult<PathIndex>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error)
    return { data: null, error: withErrorField(tenant.error, 'organizationId') }
  const tenantId = tenant.data.id
  return {
    data: await transaction(async (tx) => ({
      version: await claimsVersion(tx, tenantId),
      viewerUserId: actorUserId,
      holders: (
        await loadPathHolders(tx, {
          tenantId,
          ...(readableProjectIds ? { readableProjectIds } : {}),
        })
      ).map((holder) => redactHolder(holder, actorUserId)),
    })),
    error: null,
  }
}

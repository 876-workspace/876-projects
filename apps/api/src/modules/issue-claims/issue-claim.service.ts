import {
  getError,
  type ErrorOptions,
  type ProjectsErrorCode,
} from '../../http/errors.js'
import { claimRefusalsEnabled } from './issue-claim.enforcement.js'
import { normalizeRepository } from '@876/projects/repository-identity'
import { generateId } from '../../platform/ids.js'
import { getLogger } from '../../platform/logger.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import {
  createIssueTransaction,
  moveForClaim,
  restoreAfterLapsedClaim,
} from '../issues/index.js'
import {
  exceptHandoffSessions,
  isHandoffSession,
} from '../delivery/handoff-runtime.js'
import { scopesOverlap } from '@876/projects/path-claims'

/** A claim with no heartbeat for this long, whose session is gone, is released. */
export const CLAIM_LAPSE_SECONDS = 15n * 60n
const LIVE_EXECUTION_STATUSES = ['queued', 'running']
const DEAD_RUNTIME_STATUSES = ['exited', 'startup_failed', 'cancelled', 'lost']

/** Thrown inside a caller's transaction; services map it with `claimRefusal`. */
export class ClaimRefusedError extends Error {
  constructor(
    readonly code: ProjectsErrorCode,
    readonly options: ErrorOptions
  ) {
    super(code)
  }
}
export function claimRefusal(error: unknown) {
  return error instanceof ClaimRefusedError
    ? getError(error.code, error.options)
    : null
}

export type ClaimRequest = {
  organizationId: string
  tenantId: string
  projectId: string
  issueId: string
  runId: string
  executionId: string
  parentExecutionId?: string | null
  harnessKey?: string | null
  accountLabel?: string | null
  /** The person the claim works for; teammates see their name, never account or machine. */
  ownerUserId?: string | null
  ownerName?: string | null
  machineId?: string | null
  scopePaths?: readonly string[]
  repository?: string | null
  branch?: string | null
  /** The same delivery, a reviewer or a fix pass may share a claimed Issue. */
  join?: boolean
  timestamp: bigint
}

/** A claim counts only while its session or execution is still open. */
const liveWhere = {
  releasedAt: null,
  execution: {
    finishedAt: null,
    sessionOutcome: null,
    status: { in: LIVE_EXECUTION_STATUSES },
  },
} satisfies Prisma.IssueClaimWhereInput

const holderInclude = {
  execution: {
    select: {
      id: true,
      harnessKey: true,
      sessionTitle: true,
      lastServerActivityAt: true,
    },
  },
} satisfies Prisma.IssueClaimInclude

type HeldClaim = Prisma.IssueClaimGetPayload<{ include: typeof holderInclude }>

export function describeHolder(claim: HeldClaim, timestamp: bigint) {
  const ageSeconds = Number(timestamp - claim.startedAt)
  const harness = claim.harnessKey ?? claim.execution.harnessKey ?? 'agent'
  const minutes = Math.max(0, Math.round(ageSeconds / 60))
  return {
    claimId: claim.id,
    sessionId: claim.executionId,
    issueId: claim.issueId,
    runId: claim.runId,
    harness,
    machineId: claim.machineId,
    accountLabel: claim.accountLabel,
    repository: claim.repository,
    branch: claim.branch,
    scopePaths: claim.scopePaths,
    startedAt: Number(claim.startedAt),
    ageSeconds,
    label: `${harness}${claim.machineId ? ` on ${claim.machineId}` : ''} (session ${claim.executionId}, ${minutes} min)`,
  }
}

function issueClaimKey(tenantId: string, issueId: string): string {
  return `issue-claim:${tenantId}:${issueId}`
}

async function lockKey(
  tx: Prisma.TransactionClient,
  key: string
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`
}

/**
 * Takes one Issue's claim lock until the transaction ends. A caller that also
 * locks the Issue row takes this first, as claimIssue does, or the two deadlock.
 */
export async function lockIssueClaim(
  tx: Prisma.TransactionClient,
  tenantId: string,
  issueId: string
): Promise<void> {
  await lockKey(tx, issueClaimKey(tenantId, issueId))
}

/** Serializes claims on one Issue and on one repository branch, in a fixed order. */
async function lockClaimKeys(
  tx: Prisma.TransactionClient,
  request: Pick<
    ClaimRequest,
    'tenantId' | 'issueId' | 'repository' | 'branch' | 'scopePaths'
  >
): Promise<void> {
  const keys = [issueClaimKey(request.tenantId, request.issueId)]
  if (request.repository && request.scopePaths?.length)
    keys.push(
      `issue-claim-scope:${request.tenantId}:${request.repository}:${request.branch ?? ''}`
    )
  for (const key of keys.sort()) await lockKey(tx, key)
}

async function isAncestor(
  tx: Prisma.TransactionClient,
  tenantId: string,
  candidateId: string,
  executionId: string,
  parentExecutionId: string | null | undefined
): Promise<boolean> {
  let next = parentExecutionId ?? null
  for (let depth = 0; next && depth < 10; depth += 1) {
    if (next === candidateId) return true
    const parent = await tx.execution.findFirst({
      where: { tenantId, id: next },
      select: { parentExecutionId: true },
    })
    next = parent?.parentExecutionId ?? null
  }
  return candidateId === executionId
}

async function sameExecutionFamily(
  tx: Prisma.TransactionClient,
  tenantId: string,
  first: {
    executionId: string
    parentExecutionId: string | null | undefined
  },
  second: {
    executionId: string
    parentExecutionId: string | null | undefined
  }
): Promise<boolean> {
  return (
    (await isAncestor(
      tx,
      tenantId,
      first.executionId,
      second.executionId,
      second.parentExecutionId
    )) ||
    (await isAncestor(
      tx,
      tenantId,
      second.executionId,
      first.executionId,
      first.parentExecutionId
    ))
  )
}

/** Throws SCOPE_CONFLICT when another family holds an overlapping scope. */
async function refuseScopeConflict(
  tx: Prisma.TransactionClient,
  request: {
    tenantId: string
    executionId: string
    parentExecutionId?: string | null
    repository?: string | null
    branch?: string | null
    scopePaths: string[]
    timestamp: bigint
  }
): Promise<void> {
  const { scopePaths, repository } = request
  if (!scopePaths.length || !repository || !claimRefusalsEnabled()) return
  const sameBranch = await tx.issueClaim.findMany({
    where: {
      tenantId: request.tenantId,
      repository,
      branch: request.branch ?? null,
      scopePaths: { isEmpty: false },
      ...liveWhere,
    },
    include: holderInclude,
  })
  for (const other of sameBranch) {
    if (!scopesOverlap(scopePaths, other.scopePaths)) continue
    // A session never conflicts with its own ancestors, descendants or itself.
    if (
      await sameExecutionFamily(tx, request.tenantId, other, {
        executionId: request.executionId,
        parentExecutionId: request.parentExecutionId,
      })
    )
      continue
    const holder = describeHolder(other, request.timestamp)
    throw new ClaimRefusedError('SCOPE_CONFLICT', {
      param: 'scope',
      params: { holder: holder.label },
      details: { holder },
    })
  }
}

/**
 * Adds where a session works to the claims it holds. A claim made for a launch
 * on another machine has no repository or branch until the daemon there names
 * them, so its scope is checked only now. Returns how many claims it placed.
 */
export async function locateClaims(
  tx: Prisma.TransactionClient,
  request: {
    tenantId: string
    executionId: string
    repository: string
    branch?: string | null
    machineId?: string | null
    timestamp: bigint
  }
): Promise<number> {
  const repository = normalizeRepository(request.repository) || null
  if (!repository) return 0
  const branch = request.branch ?? null
  const claims = await tx.issueClaim.findMany({
    where: {
      tenantId: request.tenantId,
      executionId: request.executionId,
      releasedAt: null,
    },
    select: {
      id: true,
      issueId: true,
      scopePaths: true,
      parentExecutionId: true,
    },
    orderBy: { issueId: 'asc' },
  })
  for (const claim of claims) {
    await lockClaimKeys(tx, {
      tenantId: request.tenantId,
      issueId: claim.issueId,
      repository,
      branch,
      scopePaths: claim.scopePaths,
    })
    await refuseScopeConflict(tx, {
      tenantId: request.tenantId,
      executionId: request.executionId,
      parentExecutionId: claim.parentExecutionId,
      repository,
      branch,
      scopePaths: claim.scopePaths,
      timestamp: request.timestamp,
    })
    await tx.issueClaim.update({
      where: { id: claim.id },
      data: {
        repository,
        branch,
        ...(request.machineId ? { machineId: request.machineId } : {}),
        updatedAt: request.timestamp,
      },
    })
  }
  return claims.length
}

/**
 * Claims an Issue for a session inside the caller's transaction: the conflict
 * checks, the status move and the claim row are one unit, serialized per
 * Issue, so exactly one of two concurrent claims wins. Throws ClaimRefusedError
 * (ISSUE_CLAIMED, SCOPE_CONFLICT) and returns the claim id otherwise.
 */
export async function claimIssue(
  tx: Prisma.TransactionClient,
  request: ClaimRequest
): Promise<{ claimId: string; created: boolean }> {
  const repository = request.repository
    ? normalizeRepository(request.repository) || null
    : null
  request = { ...request, repository }
  const scopePaths = [...(request.scopePaths ?? [])]
  await lockClaimKeys(tx, request)

  const own = await tx.issueClaim.findFirst({
    where: {
      tenantId: request.tenantId,
      issueId: request.issueId,
      executionId: request.executionId,
      releasedAt: null,
    },
    select: { id: true },
  })
  if (own) {
    await tx.issueClaim.update({
      where: { id: own.id },
      data: {
        lastHeartbeatAt: request.timestamp,
        updatedAt: request.timestamp,
      },
    })
    return { claimId: own.id, created: false }
  }

  const heldOnIssue = await tx.issueClaim.findMany({
    where: {
      tenantId: request.tenantId,
      issueId: request.issueId,
      ...liveWhere,
    },
    include: holderInclude,
    orderBy: { startedAt: 'asc' },
  })
  let foreign: HeldClaim | undefined
  for (const claim of heldOnIssue) {
    if (claim.runId === request.runId) continue
    if (
      await sameExecutionFamily(tx, request.tenantId, claim, {
        executionId: request.executionId,
        parentExecutionId: request.parentExecutionId,
      })
    )
      continue
    foreign = claim
    break
  }
  if (foreign && !request.join) {
    const holder = describeHolder(foreign, request.timestamp)
    throw new ClaimRefusedError('ISSUE_CLAIMED', {
      param: 'issueKey',
      params: { holder: holder.label },
      details: { holder },
    })
  }

  await refuseScopeConflict(tx, { ...request, scopePaths })

  // Only the first live claim moves the Issue; joiners leave its status alone.
  const move =
    heldOnIssue.length === 0
      ? await moveForClaim(
          request.organizationId,
          request.issueId,
          createIssueTransaction(tx),
          { type: 'agent', id: request.executionId }
        )
      : null
  const claim = await tx.issueClaim.create({
    data: {
      id: generateId('issueClaim'),
      tenantId: request.tenantId,
      projectId: request.projectId,
      issueId: request.issueId,
      runId: request.runId,
      executionId: request.executionId,
      parentExecutionId: request.parentExecutionId ?? null,
      harnessKey: request.harnessKey ?? null,
      accountLabel: request.accountLabel ?? null,
      ownerUserId: request.ownerUserId ?? null,
      ownerName: request.ownerName ?? null,
      machineId: request.machineId ?? null,
      scopePaths,
      repository: request.repository ?? null,
      branch: request.branch ?? null,
      previousStatus: move?.moved ? move.previousStatus : null,
      previousStateId: move?.moved ? move.previousStateId : null,
      startedStatus: move?.moved ? move.startedStatus : null,
      joined: heldOnIssue.length > 0,
      startedAt: request.timestamp,
      lastHeartbeatAt: request.timestamp,
      createdAt: request.timestamp,
      updatedAt: request.timestamp,
    },
    select: { id: true },
  })
  return { claimId: claim.id, created: true }
}

/**
 * Releases the live claims of finished sessions. The Issue status is left to
 * the report-driven lifecycle: ending a session never restores a state.
 */
export async function releaseForExecutions(
  tx: Prisma.TransactionClient,
  tenantId: string,
  executionIds: readonly string[],
  reason: string,
  timestamp: bigint,
  keepIssueId?: string
): Promise<number> {
  if (executionIds.length === 0) return 0
  const result = await tx.issueClaim.updateMany({
    where: {
      tenantId,
      executionId: { in: [...executionIds] },
      releasedAt: null,
      ...(keepIssueId ? { issueId: { not: keepIssueId } } : {}),
    },
    data: {
      releasedAt: timestamp,
      releaseReason: reason,
      updatedAt: timestamp,
    },
  })
  return result.count
}

/**
 * A session no process vouches for: it has no runtime binding at all, or its
 * live binding's own heartbeat stopped. Joined claims of a session that never
 * sends a heartbeat would otherwise stay held forever.
 */
function silentSession(execution: {
  runtimeBinding: { runtimeStatus: string; heartbeatAt: bigint | null } | null
}): boolean {
  const binding = execution.runtimeBinding
  return binding === null || binding.heartbeatAt !== null
}

/**
 * The cleanup cycle: releases claims whose execution already ended, and
 * claims silent for 15 minutes whose process is gone, as `lapsed`. A lapsed
 * claim hands the Issue back to its previous state, unless a report (or
 * anyone else) moved it since or another live claim still holds it.
 * The heartbeat is the session's own (server activity or runtime binding),
 * so claims add no timer and no writes while the session is healthy.
 */
export async function releaseLapsed(
  tx: Prisma.TransactionClient,
  tenantId: string,
  timestamp: bigint
): Promise<{ released: number; restored: number }> {
  const cutoff = timestamp - CLAIM_LAPSE_SECONDS
  // Select cleanup candidates before applying the batch limit, so healthy
  // claims cannot indefinitely hide ended executions from reconciliation.
  const open = await tx.issueClaim.findMany({
    where: {
      tenantId,
      releasedAt: null,
      OR: [
        {
          execution: {
            OR: [
              { finishedAt: { not: null } },
              { sessionOutcome: { not: null } },
              { status: { notIn: LIVE_EXECUTION_STATUSES } },
            ],
          },
        },
        {
          lastHeartbeatAt: { lte: cutoff },
          execution: {
            AND: [
              exceptHandoffSessions,
              {
                OR: [
                  { lastServerActivityAt: null },
                  { lastServerActivityAt: { lte: cutoff } },
                ],
              },
              {
                OR: [
                  { runtimeBinding: null },
                  { runtimeBinding: { heartbeatAt: { lte: cutoff } } },
                  {
                    runtimeBinding: {
                      heartbeatAt: null,
                      runtimeStatus: { in: DEAD_RUNTIME_STATUSES },
                    },
                  },
                ],
              },
            ],
          },
        },
        {
          issue: {
            workflowState: {
              category: { in: ['completed', 'canceled'] },
            },
          },
        },
      ],
    },
    include: {
      execution: {
        select: {
          status: true,
          finishedAt: true,
          sessionOutcome: true,
          lastServerActivityAt: true,
          runtimeBinding: {
            select: { provider: true, runtimeStatus: true, heartbeatAt: true },
          },
        },
      },
      issue: {
        select: {
          workflowState: { select: { category: true } },
        },
      },
    },
    take: 200,
  })
  if (open.length === 0) return { released: 0, restored: 0 }
  const moved: typeof open = []
  const ended: string[] = []
  const lapsed: typeof open = []
  for (const claim of open) {
    const issueCategory = claim.issue.workflowState.category
    if (issueCategory === 'completed' || issueCategory === 'canceled') {
      moved.push(claim)
      continue
    }
    const execution = claim.execution
    const finished =
      execution.finishedAt !== null ||
      execution.sessionOutcome !== null ||
      !LIVE_EXECUTION_STATUSES.includes(execution.status)
    const beat = [
      claim.lastHeartbeatAt,
      execution.lastServerActivityAt,
      execution.runtimeBinding?.heartbeatAt,
    ].reduce<bigint>(
      (latest, value) => (value && value > latest ? value : latest),
      0n
    )
    const processGone =
      execution.runtimeBinding !== null &&
      DEAD_RUNTIME_STATUSES.includes(execution.runtimeBinding.runtimeStatus)
    if (finished && beat <= cutoff) lapsed.push(claim)
    else if (finished) ended.push(claim.id)
    else if (isHandoffSession(execution)) continue
    else if (beat <= cutoff && (processGone || silentSession(execution)))
      lapsed.push(claim)
  }
  if (moved.length)
    await tx.issueClaim.updateMany({
      where: {
        tenantId,
        id: { in: moved.map((claim) => claim.id) },
        releasedAt: null,
      },
      data: {
        releasedAt: timestamp,
        releaseReason: 'issue-moved',
        updatedAt: timestamp,
      },
    })
  if (ended.length)
    await tx.issueClaim.updateMany({
      where: { tenantId, id: { in: ended }, releasedAt: null },
      data: {
        releasedAt: timestamp,
        releaseReason: 'ended',
        updatedAt: timestamp,
      },
    })
  let restored = 0
  if (lapsed.length) {
    await tx.issueClaim.updateMany({
      where: {
        tenantId,
        id: { in: lapsed.map((claim) => claim.id) },
        releasedAt: null,
      },
      data: {
        releasedAt: timestamp,
        releaseReason: 'lapsed',
        updatedAt: timestamp,
      },
    })
    const organization = await tx.tenant.findUnique({
      where: { id: tenantId },
      select: { organizationId: true },
    })
    const mover = lapsed.filter(
      (claim) => claim.previousStatus && claim.startedStatus
    )
    for (const claim of mover) {
      const stillHeld = await tx.issueClaim.count({
        where: { tenantId, issueId: claim.issueId, ...liveWhere },
      })
      if (stillHeld > 0 || !organization) continue
      await tx.$executeRawUnsafe('SAVEPOINT claim_restore')
      try {
        if (
          await restoreAfterLapsedClaim(
            organization.organizationId,
            claim.issueId,
            {
              startedStatus: claim.startedStatus!,
              previousStatus: claim.previousStatus!,
            },
            createIssueTransaction(tx),
            { type: 'system', id: 'issue-claims:lapse' }
          )
        )
          restored += 1
        await tx.$executeRawUnsafe('RELEASE SAVEPOINT claim_restore')
      } catch (error) {
        // A failed statement aborts the Postgres transaction; undo to the
        // savepoint so the caller's later queries still run.
        await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT claim_restore')
        getLogger('issue-claims').warn(
          { claimId: claim.id, err: error },
          'issue_claims.restore_failed'
        )
      }
    }
  }
  return { released: moved.length + ended.length + lapsed.length, restored }
}

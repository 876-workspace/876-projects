import { Prisma } from '../../db/generated/prisma/client.js'
import { normalizeRepository } from '@876/projects/repository-identity'
import { liveClaimWhere } from './issue-claim.reads.js'
import {
  decidePath,
  type PathCaller,
  type PathHolder,
  type PathVerdict,
} from '@876/projects/path-claims'

export type PathCheckRequest = {
  tenantId: string
  repository: string
  branch: string | null
  /** Repository-relative path. */
  path: string
  /** The caller's session. */
  executionId: string
  userId: string | null
  machineId?: string | null
  checkout?: string | null
  timestamp: bigint
  /** Projects the caller may read; claims elsewhere are invisible to them. Omit for no limit. */
  readableProjectIds?: ReadonlySet<string>
}

/** Serializes path decisions for one repository branch; shared with claimIssue's scope lock. */
export async function lockRepositoryBranch(
  tx: Prisma.TransactionClient,
  tenantId: string,
  repository: string,
  branch: string | null
): Promise<void> {
  const key = `issue-claim-scope:${tenantId}:${repository}:${branch ?? ''}`
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`
}

async function ancestorsOf(
  tx: Prisma.TransactionClient,
  tenantId: string,
  parentExecutionId: string | null
): Promise<string[]> {
  const ids: string[] = []
  let next = parentExecutionId
  for (let depth = 0; next && depth < 10; depth += 1) {
    ids.push(next)
    const parent = await tx.execution.findFirst({
      where: { tenantId, id: next },
      select: { parentExecutionId: true },
    })
    next = parent?.parentExecutionId ?? null
  }
  return ids
}

/** Reads the facts of a machine row the way holders need them. */
function machineFacts(machine: {
  label: string
  facts: unknown
  lastHeartbeatAt: bigint | null
} | null) {
  const facts =
    machine?.facts && typeof machine.facts === 'object' && !Array.isArray(machine.facts)
      ? (machine.facts as Record<string, unknown>)
      : {}
  return {
    label: machine?.label ?? null,
    isPrivate: facts.private === true,
    lastSeenAt: machine?.lastHeartbeatAt ? Number(machine.lastHeartbeatAt) : 0,
  }
}

/** Live Issue claims and every checkout's uncommitted paths, as holders; only what `readable` Projects allow. */
export async function loadPathHolders(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    /** Normalized repository, or every repository when omitted. */
    repository?: string
    readableProjectIds?: ReadonlySet<string>
  }
): Promise<PathHolder[]> {
  const { tenantId, readableProjectIds: readable } = input
  const claims = await tx.issueClaim.findMany({
    where: {
      tenantId,
      ...(input.repository ? { repository: input.repository } : {}),
      ...(readable ? { projectId: { in: [...readable] } } : {}),
      ...liveClaimWhere,
    },
    include: {
      issue: { select: { identifier: true } },
      execution: { select: { harnessKey: true, lastServerActivityAt: true } },
    },
  })
  // Uncommitted work belongs to a repository, so it is visible to people who
  // can read a Project linked to that repository.
  let visibleRepositories: Set<string> | null = null
  if (readable) {
    const links = await tx.projectRepository.findMany({
      where: { tenantId, projectId: { in: [...readable] } },
      select: { repository: { select: { url: true } } },
    })
    visibleRepositories = new Set(
      links.flatMap((link) =>
        link.repository.url ? [normalizeRepository(link.repository.url)] : []
      )
    )
  }
  const uncommitted = await tx.uncommittedWork.findMany({
    where: {
      tenantId,
      ...(input.repository ? { repository: input.repository } : {}),
    },
    include: {
      machine: { select: { label: true, facts: true, lastHeartbeatAt: true } },
    },
  })
  const claimByExecution = new Map(
    claims.map((claim) => [claim.executionId, claim])
  )
  return [
    ...claims.map((claim): PathHolder => ({
      kind: 'issue',
      issueIdentifier: claim.issue.identifier,
      executionId: claim.executionId,
      parentExecutionId: claim.parentExecutionId,
      runId: claim.runId,
      ownerUserId: claim.ownerUserId,
      ownerName: claim.ownerName,
      harness: claim.harnessKey ?? claim.execution.harnessKey,
      accountLabel: claim.accountLabel,
      machineId: claim.machineId,
      machineLabel: null,
      machinePrivate: false,
      checkout: null,
      repository: claim.repository ?? '',
      branch: claim.branch,
      paths: claim.scopePaths,
      startedAt: Number(claim.startedAt),
      lastSeenAt: Number(
        [claim.lastHeartbeatAt, claim.execution.lastServerActivityAt].reduce<bigint>(
          (latest, value) => (value && value > latest ? value : latest),
          0n
        )
      ),
    })),
    ...uncommitted
      .filter(
        (row) => !visibleRepositories || visibleRepositories.has(row.repository)
      )
      .map((row): PathHolder => {
        const machine = machineFacts(row.machine)
        const attributed = row.executionId
          ? claimByExecution.get(row.executionId)
          : undefined
        return {
          kind: 'uncommitted',
          issueIdentifier: attributed?.issue.identifier ?? null,
          executionId: row.executionId,
          parentExecutionId: attributed?.parentExecutionId ?? null,
          runId: attributed?.runId ?? null,
          ownerUserId: attributed?.ownerUserId ?? null,
          ownerName: attributed?.ownerName ?? null,
          harness: attributed?.harnessKey ?? null,
          accountLabel: attributed?.accountLabel ?? null,
          machineId: row.machineId,
          machineLabel: machine.label,
          machinePrivate: machine.isPrivate,
          checkout: row.checkout,
          repository: row.repository,
          branch: row.branch,
          paths: row.paths,
          startedAt: Number(row.reportedAt),
          lastSeenAt: machine.lastSeenAt,
        }
      }),
  ]
}

/**
 * The server is the authority for edits. One call per session per path:
 * decides allow, extend or block against every live claim and every other
 * checkout's uncommitted paths on the repository, and on `extend` adds the
 * path to the caller's claim in the same serialized step, so two sessions
 * extending the same path at once see exactly one winner.
 */
export async function checkAndExtendPath(
  tx: Prisma.TransactionClient,
  request: PathCheckRequest
): Promise<PathVerdict & { claimId: string | null }> {
  const repository = normalizeRepository(request.repository)
  await lockRepositoryBranch(tx, request.tenantId, repository, request.branch)
  const now = Number(request.timestamp)
  const execution = await tx.execution.findFirst({
    where: { tenantId: request.tenantId, id: request.executionId },
    select: { runId: true, parentExecutionId: true },
  })
  const ancestors = await ancestorsOf(
    tx,
    request.tenantId,
    execution?.parentExecutionId ?? null
  )
  const holders = await loadPathHolders(tx, {
    tenantId: request.tenantId,
    repository,
    ...(request.readableProjectIds
      ? { readableProjectIds: request.readableProjectIds }
      : {}),
  })
  const own = await tx.issueClaim.findFirst({
    where: {
      tenantId: request.tenantId,
      executionId: request.executionId,
      repository,
      ...liveClaimWhere,
    },
    select: { id: true, scopePaths: true },
  })
  const caller: PathCaller = {
    userId: request.userId,
    executionId: request.executionId,
    ancestorExecutionIds: ancestors,
    runId: execution?.runId ?? null,
    machineId: request.machineId ?? null,
    checkout: request.checkout ?? null,
    hasClaim: Boolean(own),
  }
  const verdict = decidePath({
    path: request.path,
    repository,
    branch: request.branch,
    caller,
    holders,
    ownScope: own?.scopePaths ?? [],
    now,
  })
  if (verdict.decision === 'extend' && own)
    await tx.issueClaim.update({
      where: { id: own.id },
      data: {
        scopePaths: [...own.scopePaths, request.path],
        updatedAt: request.timestamp,
      },
    })
  return { ...verdict, claimId: own?.id ?? null }
}

/** Cheap change marker: the heartbeat response carries it so daemons fetch the index only when it moved. */
export const claimsVersionQuery = (tenantId: string) => Prisma.sql`
  SELECT concat_ws(':', claims.count, claims.latest, work.count, work.latest) AS version
  FROM (
    SELECT count(*) AS count, coalesce(max(updated_at), 0) AS latest
    FROM projects_issue_claims WHERE tenant_id = ${tenantId}
  ) claims, (
    SELECT count(*) AS count, coalesce(max(reported_at), 0) AS latest
    FROM projects_uncommitted_work WHERE tenant_id = ${tenantId}
  ) work`

export async function claimsVersion(
  tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
  tenantId: string
): Promise<string> {
  const [row] = await tx.$queryRaw<{ version: string }[]>(
    claimsVersionQuery(tenantId)
  )
  return row!.version
}

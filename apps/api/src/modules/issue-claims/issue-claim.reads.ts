import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { UNPLANNED_ACTOR_ID } from '../delivery/delivery.lifecycle.js'

/** A claim is live until it is released and while its execution is still open. */
export const liveClaimWhere = {
  releasedAt: null,
  execution: {
    finishedAt: null,
    sessionOutcome: null,
    status: { in: ['queued', 'running'] },
  },
} satisfies Prisma.IssueClaimWhereInput

export type IssueClaimSummary = {
  id: string
  issueId: string
  projectId: string
  sessionId: string
  parentSessionId: string | null
  launchedBySessionId?: string
  runId: string
  harness: string | null
  accountLabel: string | null
  machineId: string | null
  scopePaths: string[]
  repository: string | null
  branch: string | null
  joined: boolean
  startedAt: number
  lastHeartbeatAt: number
}

const claimInclude = {
  execution: {
    select: {
      harnessKey: true,
      launchedByExecutionId: true,
      lastServerActivityAt: true,
      runtimeBinding: { select: { heartbeatAt: true } },
    },
  },
} satisfies Prisma.IssueClaimInclude

type ClaimRow = Prisma.IssueClaimGetPayload<{ include: typeof claimInclude }>

export function summarizeClaim(row: ClaimRow): IssueClaimSummary {
  // The session's own heartbeat is the claim's heartbeat; claims write none.
  const beat = [
    row.lastHeartbeatAt,
    row.execution.lastServerActivityAt,
    row.execution.runtimeBinding?.heartbeatAt,
  ].reduce<bigint>((latest, value) => (value && value > latest ? value : latest), 0n)
  return {
    id: row.id,
    issueId: row.issueId,
    projectId: row.projectId,
    sessionId: row.executionId,
    parentSessionId: row.parentExecutionId,
    ...(row.execution.launchedByExecutionId
      ? { launchedBySessionId: row.execution.launchedByExecutionId }
      : {}),
    runId: row.runId,
    harness: row.harnessKey ?? row.execution.harnessKey,
    accountLabel: row.accountLabel,
    machineId: row.machineId,
    scopePaths: row.scopePaths,
    repository: row.repository,
    branch: row.branch,
    joined: row.joined,
    startedAt: Number(row.startedAt),
    lastHeartbeatAt: Number(beat),
  }
}

/** Live claims for Issues, keyed by Issue id. */
export async function liveClaimsForIssues(
  tenantId: string,
  issueIds: readonly string[]
): Promise<Map<string, IssueClaimSummary[]>> {
  const grouped = new Map<string, IssueClaimSummary[]>()
  if (issueIds.length === 0) return grouped
  const rows = await prisma.issueClaim.findMany({
    where: { tenantId, issueId: { in: [...issueIds] }, ...liveClaimWhere },
    include: claimInclude,
    orderBy: { startedAt: 'asc' },
  })
  for (const row of rows) {
    const list = grouped.get(row.issueId) ?? []
    list.push(summarizeClaim(row))
    grouped.set(row.issueId, list)
  }
  return grouped
}

export type ClaimLine = IssueClaimSummary & {
  issueIdentifier: string
  /** `PROJ-12 claude on hz-main 14m`, one line per claim, for the context digest. */
  line: string
}

function age(seconds: number): string {
  if (seconds < 90) return `${Math.max(0, Math.round(seconds))}s`
  if (seconds < 5400) return `${Math.round(seconds / 60)}m`
  return `${Math.round(seconds / 3600)}h`
}

/** Live claims on a project, newest last, one compact line each. */
export async function listProjectClaims(
  tenantId: string,
  projectIds: readonly string[] | undefined,
  timestamp: bigint,
  limit = 50
): Promise<ClaimLine[]> {
  if (projectIds?.length === 0) return []
  const rows = await prisma.issueClaim.findMany({
    where: {
      tenantId,
      ...(projectIds ? { projectId: { in: [...projectIds] } } : {}),
      ...liveClaimWhere,
      issue: {
        OR: [
          { creatorActorId: null },
          { creatorActorId: { not: UNPLANNED_ACTOR_ID } },
        ],
      },
    },
    include: {
      ...claimInclude,
      issue: { select: { identifier: true, creatorActorId: true } },
    },
    orderBy: { startedAt: 'asc' },
    take: Math.min(Math.max(limit, 1), 200),
  })
  return rows
    .filter(
      (row) =>
        (row.issue as { creatorActorId?: string | null }).creatorActorId !==
        UNPLANNED_ACTOR_ID
    )
    .map((row) => {
      const summary = summarizeClaim(row)
      const holder = `${summary.harness ?? 'agent'}${summary.machineId ? ` on ${summary.machineId}` : ''}`
      return {
        ...summary,
        issueIdentifier: row.issue.identifier,
        line: `${row.issue.identifier} ${holder} ${age(Number(timestamp - row.startedAt))}${summary.scopePaths.length ? ` ${summary.scopePaths.slice(0, 3).join(',')}` : ''}${summary.launchedBySessionId ? ` Launched by ${summary.launchedBySessionId}` : ''}`,
      }
    })
}

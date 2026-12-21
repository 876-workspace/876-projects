import { prisma } from '../../db/index.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import { getError, type ProjectsError } from '../../http/errors.js'

export type VerificationTraceRow = {
  id: string
  kind: 'criterion' | 'check'
  title: string
  status: 'passed' | 'pending' | 'failed' | 'waived' | 'skipped'
  friendlyStatus:
    'Verified' | 'Pending' | 'Failed' | 'Waived' | 'Not applicable'
  isGitHubEvidence: boolean
  externalUrl: string | null
  criterion: {
    id: string
    description: string
  } | null
  issue: {
    id: string
    identifier: string
    title: string
  } | null
  run: {
    id: string
    number: number
    title: string
    status: string
  } | null
  check: {
    id: string
    name: string
    command: string | null
    durationMs: number | null
  } | null
  /**
   * Criteria carry no Run link, so the Run shown is the Issue's newest
   * non-canceled Run: an approximation, never the Run that produced evidence.
   * Checks belong to their Run exactly.
   */
  runTrace: 'approximate' | 'exact' | 'none'
  updatedAt: number
}

/** Rows shown per kind; counts are never derived from these capped rows. */
export const PROJECT_VERIFICATION_ROW_LIMIT = 250

export type ProjectVerificationData = {
  counts: {
    verified: number
    pending: number
    failed: number
    waived: number
  }
  /** True when counts exceed the rows shown (criteria or checks were cut). */
  truncated: boolean
  rows: VerificationTraceRow[]
  byBucket: {
    verified: VerificationTraceRow[]
    pending: VerificationTraceRow[]
    failed: VerificationTraceRow[]
    waived: VerificationTraceRow[]
  }
}

function toFriendlyStatus(
  status: string
): 'Verified' | 'Pending' | 'Failed' | 'Waived' | 'Not applicable' {
  switch (status) {
    case 'passed':
      return 'Verified'
    case 'pending':
      return 'Pending'
    case 'failed':
      return 'Failed'
    case 'waived':
      return 'Waived'
    case 'skipped':
    default:
      return 'Not applicable'
  }
}

export async function getProjectVerificationRollup(
  tenantId: string,
  projectId: string
): Promise<{
  data: ProjectVerificationData | null
  error: ProjectsError | null
}> {
  const project = await prisma.project.findFirst({
    where: { tenantId, id: projectId },
    select: { id: true },
  })
  if (!project) {
    return { data: null, error: getError('projects/project-not-found') }
  }

  // The same scope as `progress.drilldown`: criteria of non-deleted, non-canceled
  // Issues; checks of non-canceled Runs of non-deleted Issues.
  const criterionWhere = {
    tenantId,
    issue: {
      is: {
        tenantId,
        projectId,
        deletedAt: null,
        workflowState: { is: { category: { not: 'canceled' as const } } },
      },
    },
  }
  const checkWhere = {
    tenantId,
    run: {
      is: {
        tenantId,
        projectId,
        status: { not: 'canceled' as const },
        issue: { is: { deletedAt: null } },
      },
    },
  }

  // Counts come from grouped counts over the full scope; only rows are capped.
  const [criterionCounts, checkCounts, criteria, checks] = await Promise.all([
    prisma.issueAcceptanceCriterion.groupBy({
      by: ['status'],
      where: criterionWhere,
      _count: { _all: true },
    }),
    prisma.verification.groupBy({
      by: ['status'],
      where: checkWhere,
      _count: { _all: true },
    }),
    prisma.issueAcceptanceCriterion.findMany({
      where: criterionWhere,
      include: {
        issue: {
          select: {
            id: true,
            identifier: true,
            title: true,
            runs: {
              where: { tenantId, status: { not: 'canceled' } },
              orderBy: [{ number: 'desc' }],
              take: 1,
              select: { id: true, number: true, title: true, status: true },
            },
          },
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: PROJECT_VERIFICATION_ROW_LIMIT,
    }),
    prisma.verification.findMany({
      where: checkWhere,
      include: {
        run: {
          select: {
            id: true,
            number: true,
            title: true,
            status: true,
            issue: { select: { id: true, identifier: true, title: true } },
          },
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: PROJECT_VERIFICATION_ROW_LIMIT,
    }),
  ])

  const statusTotals = new Map<string, number>()
  for (const group of [...criterionCounts, ...checkCounts])
    statusTotals.set(
      group.status,
      (statusTotals.get(group.status) ?? 0) + group._count._all
    )
  const total = (...statuses: string[]) =>
    statuses.reduce((sum, status) => sum + (statusTotals.get(status) ?? 0), 0)
  const rowTotal =
    criterionCounts.reduce((sum, g) => sum + g._count._all, 0) +
    checkCounts.reduce((sum, g) => sum + g._count._all, 0)

  const rows: VerificationTraceRow[] = []

  // Map criteria to trace rows
  for (const c of criteria) {
    const isWaived = c.status === 'waived'
    const status = (
      ['passed', 'pending', 'failed', 'waived'].includes(c.status)
        ? c.status
        : 'pending'
    ) as VerificationTraceRow['status']
    const run = c.issue.runs[0] ?? null

    rows.push({
      id: c.id,
      kind: 'criterion',
      title: c.description,
      status,
      friendlyStatus: toFriendlyStatus(c.status),
      isGitHubEvidence: false,
      externalUrl: null,
      criterion: { id: c.id, description: c.description },
      issue: {
        id: c.issue.id,
        identifier: c.issue.identifier,
        title: c.issue.title,
      },
      run: run
        ? {
            id: run.id,
            number: run.number,
            title: run.title,
            status: run.status,
          }
        : null,
      check: null,
      runTrace: run ? 'approximate' : 'none',
      updatedAt: fromDbUnixSeconds(c.updatedAt),
    })
  }

  // Map verification checks to trace rows
  for (const chk of checks) {
    const isGitHub =
      chk.evidenceProvenance === 'github' ||
      chk.kind === 'github-check' ||
      Boolean(chk.externalUrl?.includes('github.com'))
    const status = (
      ['passed', 'pending', 'failed', 'waived', 'skipped'].includes(chk.status)
        ? chk.status
        : 'pending'
    ) as VerificationTraceRow['status']

    rows.push({
      id: chk.id,
      kind: 'check',
      title: chk.name,
      status,
      friendlyStatus: toFriendlyStatus(chk.status),
      isGitHubEvidence: isGitHub,
      externalUrl: chk.externalUrl,
      criterion: null,
      issue: chk.run?.issue
        ? {
            id: chk.run.issue.id,
            identifier: chk.run.issue.identifier,
            title: chk.run.issue.title,
          }
        : null,
      run: chk.run
        ? {
            id: chk.run.id,
            number: chk.run.number,
            title: chk.run.title,
            status: chk.run.status,
          }
        : null,
      check: {
        id: chk.id,
        name: chk.name,
        command: chk.command || null,
        durationMs: chk.durationMs,
      },
      runTrace: 'exact',
      updatedAt: fromDbUnixSeconds(chk.updatedAt),
    })
  }

  // Buckets mirror `progress.drilldown`: verified = passed + waived.
  const verifiedRows = rows.filter(
    (r) => r.status === 'passed' || r.status === 'waived'
  )
  const pendingRows = rows.filter((r) => r.status === 'pending')
  const failedRows = rows.filter((r) => r.status === 'failed')
  const waivedRows = rows.filter((r) => r.status === 'waived')

  return {
    data: {
      counts: {
        verified: total('passed', 'waived'),
        pending: total('pending'),
        failed: total('failed'),
        waived: total('waived'),
      },
      truncated: rows.length < rowTotal,
      rows,
      byBucket: {
        verified: verifiedRows,
        pending: pendingRows,
        failed: failedRows,
        waived: waivedRows,
      },
    },
    error: null,
  }
}

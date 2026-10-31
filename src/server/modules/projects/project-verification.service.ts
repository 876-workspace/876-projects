import { prisma } from '../../db/index.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { getProjectProgressDrilldown } from './project-progress.service.js'

export type VerificationTraceRow = {
  id: string
  kind: 'criterion' | 'check'
  title: string
  status: 'passed' | 'pending' | 'failed' | 'waived' | 'skipped'
  friendlyStatus: 'Verified' | 'Pending' | 'Failed' | 'Waived' | 'Not applicable'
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
  updatedAt: number
}

export type ProjectVerificationData = {
  counts: {
    verified: number
    pending: number
    failed: number
    waived: number
  }
  rows: VerificationTraceRow[]
  byBucket: {
    verified: VerificationTraceRow[]
    pending: VerificationTraceRow[]
    failed: VerificationTraceRow[]
    waived: VerificationTraceRow[]
  }
}

function toFriendlyStatus(status: string): 'Verified' | 'Pending' | 'Failed' | 'Waived' | 'Not applicable' {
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
): Promise<{ data: ProjectVerificationData | null; error: ProjectsError | null }> {
  const project = await prisma.project.findFirst({
    where: { tenantId, id: projectId },
    select: { id: true },
  })
  if (!project) {
    return { data: null, error: getError('projects/project-not-found') }
  }

  // Acceptance criteria from issues of this project (excluding deleted issues and canceled states)
  const criteria = await prisma.issueAcceptanceCriterion.findMany({
    where: {
      tenantId,
      issue: {
        is: {
          tenantId,
          projectId,
          deletedAt: null,
          workflowState: { is: { category: { not: 'canceled' } } },
        },
      },
    },
    include: {
      issue: {
        select: {
          id: true,
          identifier: true,
          title: true,
          runs: {
            where: { tenantId, status: { not: 'canceled' } },
            orderBy: { updatedAt: 'desc' },
            take: 1,
            select: { id: true, number: true, title: true, status: true },
          },
        },
      },
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: 500,
  })

  // Verification checks from runs of this project (excluding canceled runs)
  const checks = await prisma.verification.findMany({
    where: {
      tenantId,
      run: { is: { tenantId, projectId, status: { not: 'canceled' } } },
    },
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
    take: 500,
  })

  const rows: VerificationTraceRow[] = []

  // Map criteria to trace rows
  for (const c of criteria) {
    const isWaived = c.status === 'waived'
    const status = (['passed', 'pending', 'failed', 'waived'].includes(c.status)
      ? c.status
      : 'pending') as VerificationTraceRow['status']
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
        ? { id: run.id, number: run.number, title: run.title, status: run.status }
        : null,
      check: null,
      updatedAt: fromDbUnixSeconds(c.updatedAt),
    })
  }

  // Map verification checks to trace rows
  for (const chk of checks) {
    const isGitHub =
      chk.evidenceProvenance === 'github' ||
      chk.kind === 'github-check' ||
      Boolean(chk.externalUrl?.includes('github.com'))
    const status = (['passed', 'pending', 'failed', 'waived', 'skipped'].includes(
      chk.status
    )
      ? chk.status
      : 'pending') as VerificationTraceRow['status']

    rows.push({
      id: chk.id,
      kind: 'check',
      title: chk.name,
      status,
      friendlyStatus: toFriendlyStatus(chk.status),
      isGitHubEvidence: isGitHub,
      externalUrl: chk.externalUrl,
      criterion: null,
      issue: chk.run.issue
        ? {
            id: chk.run.issue.id,
            identifier: chk.run.issue.identifier,
            title: chk.run.issue.title,
          }
        : null,
      run: {
        id: chk.run.id,
        number: chk.run.number,
        title: chk.run.title,
        status: chk.run.status,
      },
      check: {
        id: chk.id,
        name: chk.name,
        command: chk.command || null,
        durationMs: chk.durationMs,
      },
      updatedAt: fromDbUnixSeconds(chk.updatedAt),
    })
  }

  // Count exactly matching progress buckets
  // In project-progress: verified = passed + waived
  const verifiedRows = rows.filter((r) => r.status === 'passed' || r.status === 'waived')
  const pendingRows = rows.filter((r) => r.status === 'pending')
  const failedRows = rows.filter((r) => r.status === 'failed')
  const waivedRows = rows.filter((r) => r.status === 'waived')

  return {
    data: {
      counts: {
        verified: verifiedRows.length,
        pending: pendingRows.length,
        failed: failedRows.length,
        waived: waivedRows.length,
      },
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

import { prisma } from '../../db/index.js'
import type {
  CapacityRow,
  DeliveryChangeEntryRow,
  DeliveryDeploymentRow,
  DeliveryRegressionBugRow,
  DeliveryReportUnitRow,
  ReportBillingRow,
  ReportBudgetRow,
  ReportIssueRow,
  ReportProjectRow,
  ReportRateRow,
  ReportTimeEntryRow,
} from './reports.serializers.js'

export type CreateCapacityParams = {
  id: string
  tenantId: string
  userId: string
  minutesPerWeek: number
  effectiveFrom: bigint
  effectiveTo: bigint | null
  createdAt: bigint
  updatedAt: bigint
}

export type UpdateCapacityParams = {
  minutesPerWeek?: number
  effectiveFrom?: bigint
  effectiveTo?: bigint | null
  updatedAt: bigint
}

const liveCapacityWhere = { deletedAt: null } as const

export async function listCapacities(
  tenantId: string,
  filter: { userId?: string }
): Promise<CapacityRow[]> {
  const rows = await prisma.memberCapacity.findMany({
    where: {
      tenantId,
      ...liveCapacityWhere,
      ...(filter.userId ? { userId: filter.userId } : {}),
    },
    orderBy: [{ userId: 'asc' }, { effectiveFrom: 'asc' }, { id: 'asc' }],
  })
  return rows as unknown as CapacityRow[]
}

export async function retrieveCapacity(
  tenantId: string,
  capacityId: string
): Promise<CapacityRow | null> {
  const row = await prisma.memberCapacity.findFirst({
    where: { tenantId, id: capacityId, ...liveCapacityWhere },
  })
  return row as unknown as CapacityRow | null
}

export async function createCapacity(
  params: CreateCapacityParams
): Promise<CapacityRow> {
  const row = await prisma.memberCapacity.create({ data: params })
  return row as unknown as CapacityRow
}

export async function updateCapacity(
  capacityId: string,
  params: UpdateCapacityParams
): Promise<CapacityRow> {
  const row = await prisma.memberCapacity.update({
    where: { id: capacityId },
    data: { ...params },
  })
  return row as unknown as CapacityRow
}

export async function softDeleteCapacity(
  capacityId: string,
  params: {
    deletedAt: bigint
    deletedBy: string | null
    deletionReason: string | null
    updatedAt: bigint
  }
): Promise<CapacityRow> {
  const row = await prisma.memberCapacity.update({
    where: { id: capacityId },
    data: params,
  })
  return row as unknown as CapacityRow
}

export type ReportReadAccess =
  | string[]
  | { readableTeamIds?: string[]; readableProjectIds?: string[] }

function normalizeReportAccess(access?: ReportReadAccess): {
  readableTeamIds?: string[]
  readableProjectIds?: string[]
} {
  if (!access) return {}
  if (Array.isArray(access)) return { readableTeamIds: access }
  return access
}

export async function listReportProjects(
  tenantId: string,
  access?: ReportReadAccess
): Promise<ReportProjectRow[]> {
  const { readableTeamIds, readableProjectIds } = normalizeReportAccess(access)
  const rows = await prisma.project.findMany({
    where: {
      tenantId,
      archivedAt: null,
      ...(readableProjectIds !== undefined
        ? { id: { in: readableProjectIds } }
        : readableTeamIds !== undefined
          ? {
              issues: {
                some: {
                  tenantId,
                  deletedAt: null,
                  teamId: { in: readableTeamIds },
                },
              },
            }
          : {}),
    },
    select: {
      id: true,
      tenantId: true,
      name: true,
      key: true,
      archivedAt: true,
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })
  return rows as unknown as ReportProjectRow[]
}

export async function retrieveReportProject(
  tenantId: string,
  projectIdOrKey: string,
  access?: ReportReadAccess
): Promise<ReportProjectRow | null> {
  const { readableTeamIds, readableProjectIds } = normalizeReportAccess(access)
  const readableProjectScope =
    readableProjectIds !== undefined
      ? { id: { in: readableProjectIds } }
      : readableTeamIds !== undefined
        ? {
            issues: {
              some: {
                tenantId,
                deletedAt: null,
                teamId: { in: readableTeamIds },
              },
            },
          }
        : {}
  if (projectIdOrKey.startsWith('prj_')) {
    const row = await prisma.project.findFirst({
      where: {
        tenantId,
        id: projectIdOrKey,
        archivedAt: null,
        ...readableProjectScope,
      },
      select: {
        id: true,
        tenantId: true,
        name: true,
        key: true,
        archivedAt: true,
      },
    })
    if (row) return row as unknown as ReportProjectRow
  }
  const keyed = await prisma.project.findFirst({
    where: {
      tenantId,
      key: projectIdOrKey.toUpperCase(),
      archivedAt: null,
      ...readableProjectScope,
    },
    select: {
      id: true,
      tenantId: true,
      name: true,
      key: true,
      archivedAt: true,
    },
  })
  return keyed as unknown as ReportProjectRow | null
}

export async function listReportIssues(
  tenantId: string,
  filter: { projectId?: string },
  access?: ReportReadAccess
): Promise<ReportIssueRow[]> {
  const { readableTeamIds, readableProjectIds } = normalizeReportAccess(access)
  const projectWhere =
    readableProjectIds !== undefined
      ? filter.projectId
        ? readableProjectIds.includes(filter.projectId)
          ? { projectId: filter.projectId }
          : { projectId: { in: [] as string[] } }
        : { projectId: { in: readableProjectIds } }
      : filter.projectId
        ? { projectId: filter.projectId }
        : {}
  const teamWhere =
    readableTeamIds === undefined
      ? {}
      : readableProjectIds !== undefined
        ? { OR: [{ teamId: null }, { teamId: { in: readableTeamIds } }] }
        : { teamId: { in: readableTeamIds } }
  const rows = await prisma.issue.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...projectWhere,
      ...teamWhere,
    },
    select: {
      id: true,
      tenantId: true,
      projectId: true,
      identifier: true,
      title: true,
      status: true,
      typeKey: true,
      assigneeUserId: true,
      estimate: true,
      dueDate: true,
      deletedAt: true,
    },
    orderBy: [{ id: 'asc' }],
  })
  return rows as unknown as ReportIssueRow[]
}

export async function listReportTimeEntries(
  tenantId: string,
  filter: { projectId?: string; from?: number; to?: number },
  access?: ReportReadAccess
): Promise<ReportTimeEntryRow[]> {
  const { readableTeamIds, readableProjectIds } = normalizeReportAccess(access)
  const projectWhere =
    readableProjectIds !== undefined
      ? filter.projectId
        ? readableProjectIds.includes(filter.projectId)
          ? { projectId: filter.projectId }
          : { projectId: { in: [] as string[] } }
        : { projectId: { in: readableProjectIds } }
      : filter.projectId
        ? { projectId: filter.projectId }
        : {}
  const teamWhere =
    readableTeamIds === undefined
      ? {}
      : readableProjectIds !== undefined
        ? {
            OR: [
              { issueId: null },
              { issue: { is: { teamId: null } } },
              { issue: { is: { teamId: { in: readableTeamIds } } } },
            ],
          }
        : { issue: { is: { teamId: { in: readableTeamIds } } } }
  const rows = await prisma.timeEntry.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...projectWhere,
      ...teamWhere,
      ...(filter.from !== undefined || filter.to !== undefined
        ? {
            startedAt: {
              ...(filter.from !== undefined
                ? { gte: BigInt(filter.from) }
                : {}),
              ...(filter.to !== undefined ? { lt: BigInt(filter.to) } : {}),
            },
          }
        : {}),
    },
    select: {
      id: true,
      tenantId: true,
      projectId: true,
      issueId: true,
      userId: true,
      startedAt: true,
      durationMinutes: true,
      billable: true,
      deletedAt: true,
    },
    orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
  })
  return rows as unknown as ReportTimeEntryRow[]
}

export async function listReportBudgets(
  tenantId: string,
  filter: { projectId?: string }
): Promise<ReportBudgetRow[]> {
  const rows = await prisma.budget.findMany({
    where: {
      tenantId,
      ...(filter.projectId ? { projectId: filter.projectId } : {}),
    },
    select: {
      id: true,
      tenantId: true,
      projectId: true,
      scope: true,
      amountMinor: true,
      hours: true,
      thresholdPercent: true,
    },
    orderBy: [{ id: 'asc' }],
  })
  return rows as unknown as ReportBudgetRow[]
}

export async function listReportRates(
  tenantId: string,
  filter: { projectId?: string }
): Promise<ReportRateRow[]> {
  const rows = await prisma.rate.findMany({
    where: {
      tenantId,
      ...(filter.projectId
        ? { OR: [{ projectId: filter.projectId }, { projectId: null }] }
        : {}),
    },
    select: {
      id: true,
      tenantId: true,
      projectId: true,
      userId: true,
      scope: true,
      billRateMinor: true,
      costRateMinor: true,
      effectiveFrom: true,
      effectiveTo: true,
    },
    orderBy: [{ id: 'asc' }],
  })
  return rows as unknown as ReportRateRow[]
}

export async function retrieveReportBilling(
  tenantId: string,
  projectId: string
): Promise<ReportBillingRow | null> {
  const row = await prisma.projectBilling.findFirst({
    where: { tenantId, projectId },
    select: { projectId: true, currency: true },
  })
  return row as unknown as ReportBillingRow | null
}

export async function retrieveReportReleaseUnit(
  tenantId: string,
  unitRef: string,
  projectId?: string
): Promise<DeliveryReportUnitRow | null> {
  const row = await prisma.releaseUnit.findFirst({
    where: {
      tenantId,
      ...(projectId ? { projectId } : {}),
      OR: [
        { id: unitRef },
        { tagPrefix: unitRef },
        { packageName: unitRef },
        { softwareEntityId: unitRef },
      ],
    },
    select: {
      id: true,
      projectId: true,
      tagPrefix: true,
      packageName: true,
    },
  })
  return row
}

export async function listDeliveryDeployments(
  tenantId: string,
  filter: {
    projectId?: string
    releaseUnitId?: string
    readableProjectIds?: string[]
  }
): Promise<DeliveryDeploymentRow[]> {
  if (filter.readableProjectIds && filter.readableProjectIds.length === 0) {
    return []
  }
  const projectFilter = filter.projectId
    ? { projectId: filter.projectId }
    : filter.readableProjectIds
      ? { projectId: { in: filter.readableProjectIds } }
      : {}
  const rows = await prisma.deployment.findMany({
    where: {
      tenantId,
      environment: 'production',
      release: {
        ...projectFilter,
        ...(filter.releaseUnitId ? { releaseUnitId: filter.releaseUnitId } : {}),
      },
    },
    select: {
      id: true,
      releaseId: true,
      environment: true,
      status: true,
      startedAt: true,
      finishedAt: true,
      release: {
        select: {
          releaseUnitId: true,
          projectId: true,
        },
      },
    },
    orderBy: [{ startedAt: 'asc' }, { id: 'asc' }],
  })
  return rows.map((row) => ({
    id: row.id,
    releaseId: row.releaseId,
    releaseUnitId: row.release.releaseUnitId,
    projectId: row.release.projectId,
    environment: row.environment,
    status: row.status,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
  }))
}

export async function listDeliveryChangeEntriesWithMergeTimes(
  tenantId: string,
  releaseIds: string[]
): Promise<DeliveryChangeEntryRow[]> {
  if (releaseIds.length === 0) return []
  const entries = await prisma.changeEntry.findMany({
    where: { tenantId, releaseId: { in: releaseIds } },
    select: {
      id: true,
      releaseId: true,
      pullRequestUrl: true,
      issueId: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })

  const prUrls = Array.from(
    new Set(
      entries
        .map((entry) => entry.pullRequestUrl)
        .filter((url): url is string => Boolean(url))
    )
  )
  const issueIds = Array.from(
    new Set(
      entries
        .map((entry) => entry.issueId)
        .filter((id): id is string => Boolean(id))
    )
  )

  const [prsByUrl, issueLinks] = await Promise.all([
    prUrls.length > 0
      ? prisma.codePullRequest.findMany({
          where: { tenantId, url: { in: prUrls }, mergedAt: { not: null } },
          select: { url: true, mergedAt: true },
        })
      : Promise.resolve([]),
    issueIds.length > 0
      ? prisma.workItemDevelopmentLink.findMany({
          where: {
            tenantId,
            workItemId: { in: issueIds },
            codePullRequestId: { not: null },
            codePullRequest: { mergedAt: { not: null } },
          },
          select: {
            workItemId: true,
            codePullRequest: { select: { url: true, mergedAt: true } },
          },
        })
      : Promise.resolve([]),
  ])

  const mergedByUrl = new Map<string, bigint>()
  for (const pr of prsByUrl) {
    if (pr.mergedAt !== null) mergedByUrl.set(pr.url, pr.mergedAt)
  }
  const mergedByIssue = new Map<string, bigint>()
  for (const link of issueLinks) {
    const mergedAt = link.codePullRequest?.mergedAt
    if (mergedAt === null || mergedAt === undefined) continue
    if (link.codePullRequest?.url) {
      mergedByUrl.set(link.codePullRequest.url, mergedAt)
    }
    const existing = mergedByIssue.get(link.workItemId)
    if (existing === undefined || mergedAt > existing) {
      mergedByIssue.set(link.workItemId, mergedAt)
    }
  }

  return entries
    .filter((entry): entry is typeof entry & { releaseId: string } =>
      Boolean(entry.releaseId)
    )
    .map((entry) => {
      const mergedFromUrl = entry.pullRequestUrl
        ? (mergedByUrl.get(entry.pullRequestUrl) ?? null)
        : null
      const mergedFromIssue = entry.issueId
        ? (mergedByIssue.get(entry.issueId) ?? null)
        : null
      return {
        id: entry.id,
        releaseId: entry.releaseId,
        createdAt: entry.createdAt,
        mergedAt: mergedFromUrl ?? mergedFromIssue,
      }
    })
}

export async function listDeliveryRegressionBugs(
  tenantId: string,
  releaseIds: string[]
): Promise<DeliveryRegressionBugRow[]> {
  if (releaseIds.length === 0) return []
  const rows = await prisma.issue.findMany({
    where: {
      tenantId,
      deletedAt: null,
      introducedInReleaseId: { in: releaseIds },
    },
    select: {
      id: true,
      introducedInReleaseId: true,
      createdAt: true,
    },
  })
  return rows.filter(
    (row): row is DeliveryRegressionBugRow =>
      row.introducedInReleaseId !== null
  )
}

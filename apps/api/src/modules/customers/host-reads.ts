import { getPrisma } from './customers-db.repository.js'
import type { PrismaClient } from '../../db/generated/prisma/client.js'

export type HostTenant = {
  id: string
  organizationId: string
}

export type HostProject = {
  id: string
  tenantId: string
  name: string
  key: string
}

export type HostIssue = {
  id: string
  tenantId: string
  projectId: string | null
  number: number
  identifier: string
  title: string
  description: string | null
  summary: string | null
  status: string
  typeKey: string
  workItemTypeId: string | null
  goalId: string | null
  releaseId: string | null
  archivedAt: bigint | null
  deletedAt: bigint | null
}

export type HostIssueAcceptanceCriterion = {
  id: string
  tenantId: string
  issueId: string
  description: string
  position: number
  status: string
}

export type HostIssueWithAcceptance = HostIssue & {
  acceptanceCriteria: HostIssueAcceptanceCriterion[]
}

export type HostReadsPrisma = Pick<PrismaClient, 'tenant' | 'project'>

export type HostIssuesPrisma = Pick<
  PrismaClient,
  'issue' | 'issueAcceptanceCriterion'
>

const HOST_ISSUE_SELECT = {
  id: true,
  tenantId: true,
  projectId: true,
  number: true,
  identifier: true,
  title: true,
  description: true,
  summary: true,
  status: true,
  typeKey: true,
  workItemTypeId: true,
  goalId: true,
  releaseId: true,
  archivedAt: true,
  deletedAt: true,
} as const

const HOST_ACCEPTANCE_CRITERION_SELECT = {
  id: true,
  tenantId: true,
  issueId: true,
  description: true,
  position: true,
  status: true,
} as const

export async function resolveTenant(
  organizationId: string,
  prisma: HostReadsPrisma = getPrisma()
): Promise<HostTenant | null> {
  return prisma.tenant.findUnique({
    where: { organizationId },
    select: { id: true, organizationId: true },
  })
}

export async function resolveProject(
  tenantId: string,
  projectId: string,
  prisma: HostReadsPrisma = getPrisma()
): Promise<HostProject | null> {
  return prisma.project.findFirst({
    where: { id: projectId, tenantId, archivedAt: null },
    select: { id: true, tenantId: true, name: true, key: true },
  })
}

export async function resolveProjectsMap(
  tenantId: string,
  projectIds: readonly string[],
  prisma: HostReadsPrisma = getPrisma()
): Promise<Map<string, HostProject>> {
  const uniqueIds = [...new Set(projectIds.filter(Boolean))]
  const map = new Map<string, HostProject>()
  if (uniqueIds.length === 0) return map

  const rows = await prisma.project.findMany({
    where: { tenantId, id: { in: uniqueIds } },
    select: { id: true, tenantId: true, name: true, key: true },
  })
  for (const row of rows) {
    map.set(row.id, row)
  }
  return map
}

export async function resolveIssue(
  tenantId: string,
  issueId: string,
  prisma: Pick<PrismaClient, 'issue'> = getPrisma()
): Promise<HostIssue | null> {
  return prisma.issue.findFirst({
    where: { id: issueId, tenantId, deletedAt: null },
    select: HOST_ISSUE_SELECT,
  })
}

export async function resolveIssuesByIds(
  tenantId: string,
  issueIds: readonly string[],
  prisma: Pick<PrismaClient, 'issue'> = getPrisma()
): Promise<HostIssue[]> {
  const uniqueIds = [...new Set(issueIds.filter(Boolean))]
  if (uniqueIds.length === 0) return []

  const rows = await prisma.issue.findMany({
    where: { tenantId, id: { in: uniqueIds }, deletedAt: null },
    select: HOST_ISSUE_SELECT,
  })
  const byId = new Map(rows.map((row) => [row.id, row]))
  const ordered: HostIssue[] = []
  for (const id of uniqueIds) {
    const match = byId.get(id)
    if (match) ordered.push(match)
  }
  return ordered
}

export async function resolveIssuesWithAcceptance(
  tenantId: string,
  issueIds: readonly string[],
  prisma: HostIssuesPrisma = getPrisma()
): Promise<HostIssueWithAcceptance[]> {
  const uniqueIds = [...new Set(issueIds.filter(Boolean))]
  if (uniqueIds.length === 0) return []

  const [issues, criteria] = await Promise.all([
    prisma.issue.findMany({
      where: { tenantId, id: { in: uniqueIds }, deletedAt: null },
      select: HOST_ISSUE_SELECT,
    }),
    prisma.issueAcceptanceCriterion.findMany({
      where: { tenantId, issueId: { in: uniqueIds } },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: HOST_ACCEPTANCE_CRITERION_SELECT,
    }),
  ])

  const criteriaByIssueId = new Map<string, HostIssueAcceptanceCriterion[]>()
  for (const criterion of criteria) {
    const existing = criteriaByIssueId.get(criterion.issueId)
    if (existing) {
      existing.push(criterion)
    } else {
      criteriaByIssueId.set(criterion.issueId, [criterion])
    }
  }

  const issueById = new Map(issues.map((row) => [row.id, row]))
  const ordered: HostIssueWithAcceptance[] = []
  for (const id of uniqueIds) {
    const issue = issueById.get(id)
    if (issue) {
      ordered.push({
        ...issue,
        acceptanceCriteria: criteriaByIssueId.get(id) ?? [],
      })
    }
  }
  return ordered
}

export type HostGoal = {
  id: string
  tenantId: string
  projectId: string
  key: string
  name: string
  summary: string | null
  description: string | null
  status: string
  ownerUserId: string | null
  startDate: bigint | null
  targetDate: bigint | null
  completedAt: bigint | null
  position: number
  clientVisible: boolean
  deletedAt: bigint | null
}

const HOST_GOAL_SELECT = {
  id: true,
  tenantId: true,
  projectId: true,
  key: true,
  name: true,
  summary: true,
  description: true,
  status: true,
  ownerUserId: true,
  startDate: true,
  targetDate: true,
  completedAt: true,
  position: true,
  clientVisible: true,
  deletedAt: true,
} as const

export async function resolveGoal(
  tenantId: string,
  goalId: string,
  prisma: Pick<PrismaClient, 'goal'> = getPrisma()
): Promise<HostGoal | null> {
  return prisma.goal.findFirst({
    where: { id: goalId, tenantId, deletedAt: null },
    select: HOST_GOAL_SELECT,
  })
}

export async function resolveGoalsMap(
  tenantId: string,
  goalIds: readonly string[],
  prisma: Pick<PrismaClient, 'goal'> = getPrisma()
): Promise<Map<string, HostGoal>> {
  const uniqueIds = [...new Set(goalIds.filter(Boolean))]
  const map = new Map<string, HostGoal>()
  if (uniqueIds.length === 0) return map

  const rows = await prisma.goal.findMany({
    where: { tenantId, id: { in: uniqueIds }, deletedAt: null },
    select: HOST_GOAL_SELECT,
  })
  for (const row of rows) {
    map.set(row.id, row)
  }
  return map
}

export type HostRelease = {
  id: string
  tenantId: string
  projectId: string
  name: string
  description: string | null
  status: string
  startDate: bigint | null
  releaseDate: bigint | null
  releasedAt: bigint | null
}

const HOST_RELEASE_SELECT = {
  id: true,
  tenantId: true,
  projectId: true,
  name: true,
  description: true,
  status: true,
  startDate: true,
  releaseDate: true,
  releasedAt: true,
} as const

export async function resolveRelease(
  tenantId: string,
  releaseId: string,
  prisma: Pick<PrismaClient, 'release'> = getPrisma()
): Promise<HostRelease | null> {
  return prisma.release.findFirst({
    where: { id: releaseId, tenantId },
    select: HOST_RELEASE_SELECT,
  })
}

export async function resolveReleasesMap(
  tenantId: string,
  releaseIds: readonly string[],
  prisma: Pick<PrismaClient, 'release'> = getPrisma()
): Promise<Map<string, HostRelease>> {
  const uniqueIds = [...new Set(releaseIds.filter(Boolean))]
  const map = new Map<string, HostRelease>()
  if (uniqueIds.length === 0) return map

  const rows = await prisma.release.findMany({
    where: { tenantId, id: { in: uniqueIds } },
    select: HOST_RELEASE_SELECT,
  })
  for (const row of rows) {
    map.set(row.id, row)
  }
  return map
}

export async function resolveReleaseIssues(
  tenantId: string,
  releaseId: string,
  prisma: Pick<PrismaClient, 'issue'> = getPrisma()
): Promise<HostIssue[]> {
  return prisma.issue.findMany({
    where: { tenantId, releaseId, deletedAt: null },
    orderBy: [{ number: 'asc' }, { createdAt: 'asc' }],
    select: HOST_ISSUE_SELECT,
  })
}

export type HostDocsPage = {
  id: string
  tenantId: string
  projectId: string
  key: string
  title: string
  summary: string | null
  entityId: string | null
  mode: string
  audience: string
  visibility: string
  lifecycle: string
  parentPageId: string | null
  navigationOrder: number | null
  publishedRevisionId: string | null
}

const HOST_DOCS_PAGE_SELECT = {
  id: true,
  tenantId: true,
  projectId: true,
  key: true,
  title: true,
  summary: true,
  entityId: true,
  mode: true,
  audience: true,
  visibility: true,
  lifecycle: true,
  parentPageId: true,
  navigationOrder: true,
  publishedRevisionId: true,
} as const

export async function resolveDocsPage(
  tenantId: string,
  docsPageId: string,
  prisma: Pick<PrismaClient, 'docsPage'> = getPrisma()
): Promise<HostDocsPage | null> {
  return prisma.docsPage.findFirst({
    where: { id: docsPageId, tenantId },
    select: HOST_DOCS_PAGE_SELECT,
  })
}

import {
  projectViewFilterSchema,
  SAVED_VIEW_FILTER_VERSION,
  type ProjectViewFilter,
} from '@876/projects/contracts'
import type { ProjectProgress } from '@876/projects/project-progress'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as customFields from '../custom-fields/index.js'
import { openBlockedProjectIssuesWhere } from '../issues/issue-filter-query.js'
import type { KnowledgeActor } from '../software/knowledge.actor.js'
import * as tenants from '../tenants/index.js'
import { getProjectProgressMany } from './project-progress.service.js'
import {
  serializeProject,
  type SerializedProject,
} from './projects.serializers.js'

export type PortfolioTeamBadge = {
  teamId: string
  key: string
  name: string
  role: 'lead' | 'contributor'
}

export type PortfolioProjectItem = {
  project: SerializedProject
  teams: PortfolioTeamBadge[]
  memberUserIds: string[]
  progress: ProjectProgress
  blockedIssueCount: number
  lastUpdateAt: number | null
}

export type PortfolioListResult = {
  items: PortfolioProjectItem[]
  availableTeams: { id: string; key: string; name: string }[]
  availableCustomers: string[]
  appliedFilters: ProjectViewFilter
  /** True when matching Projects may exist beyond `items`; use `nextCursor`. */
  truncated: boolean
  nextCursor: string | null
}

/** Projects returned per page, candidates read per batch, and scan ceiling. */
export const PORTFOLIO_PAGE_LIMIT = 250
const PORTFOLIO_SCAN_CEILING = 1000

export function parsePortfolioFilters(
  raw: Partial<ProjectViewFilter> | Record<string, unknown> | undefined
):
  | { filters: ProjectViewFilter; error: null }
  | { filters: null; error: ProjectsError } {
  const input = {
    v: SAVED_VIEW_FILTER_VERSION,
    ...(raw ?? {}),
  }
  const parsed = projectViewFilterSchema.safeParse(input)
  if (!parsed.success) {
    return {
      filters: null,
      error: getError('projects/invalid-request', {
        param: 'filters',
        description: `Invalid project portfolio filters: ${parsed.error.issues[0]?.message ?? 'invalid'}`,
      }),
    }
  }
  return { filters: parsed.data, error: null }
}

/**
 * Bulk portfolio query for workspace `/projects`.
 *
 * Executes a fixed number of queries regardless of project count:
 * 1. Candidate projects matching SQL-level filters (status, health, lead, team,
 *    member, customer, targetDate range, overdue, search `q`).
 * 2. Bulk `ProjectTeam`, `ProjectMember`, `StatusUpdate` groupBy, blocked
 *    `Issue` groupBy, custom fields, and `getProjectProgressMany(tenantId, ids)`.
 * 3. Server-side evaluation of roll-up filters (`maxUpdateAgeDays`, `blocked`,
 *    `activeRun`, `failedRun`, `verificationPending`, `docsPending`).
 */
export async function listPortfolioProjects(
  organizationId: string,
  rawFilters?: Partial<ProjectViewFilter> | Record<string, unknown>,
  options: { cursor?: string; actor?: KnowledgeActor } = {}
): Promise<
  | { data: PortfolioListResult; error: null }
  | { data: null; error: ProjectsError }
> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) {
    return { data: null, error: getError('projects/tenant-not-found') }
  }
  const tenantId = tenant.id

  const parsed = parsePortfolioFilters(rawFilters)
  if (parsed.error) {
    return { data: null, error: parsed.error }
  }
  const filters = parsed.filters
  const nowSec = nowUnixSeconds()
  const hiddenIds = options.actor
    ? await (
        await import('../software/project-access.js')
      ).hiddenProjectIds(tenantId, options.actor)
    : []

  const where: Prisma.ProjectWhereInput = {
    tenantId,
    archivedAt: null,
    ...(hiddenIds.length > 0 ? { id: { notIn: hiddenIds } } : {}),
  }

  if (
    filters.status &&
    filters.status.length > 0 &&
    !filters.status.includes('all')
  ) {
    where.status = { in: filters.status }
  }

  if (filters.health && filters.health.length > 0) {
    where.health = { in: filters.health }
  }

  if (filters.leadUserId && filters.leadUserId.length > 0) {
    where.leadUserId = { in: filters.leadUserId }
  }

  if (filters.customerId && filters.customerId.length > 0) {
    where.customerId = { in: filters.customerId }
  }

  if (filters.teamId && filters.teamId.length > 0) {
    // Only open Teams can be filtered on, so a private Team's Projects are
    // never revealed by passing its id.
    where.teams = {
      some: {
        tenantId,
        teamId: { in: filters.teamId },
        team: { is: { accessMode: 'open' } },
      },
    }
  }

  if (filters.memberUserId && filters.memberUserId.length > 0) {
    where.OR = [
      { leadUserId: { in: filters.memberUserId } },
      { members: { some: { userId: { in: filters.memberUserId } } } },
    ]
  }

  const targetDateFilter: Prisma.BigIntNullableFilter = {}
  if (filters.targetDateFrom !== undefined) {
    targetDateFilter.gte = toDbUnixSeconds(filters.targetDateFrom)
  }
  if (filters.targetDateTo !== undefined) {
    targetDateFilter.lte = toDbUnixSeconds(filters.targetDateTo)
  }
  if (filters.overdue === true) {
    targetDateFilter.not = null
    const cutoff = toDbUnixSeconds(nowSec)
    targetDateFilter.lt =
      targetDateFilter.lte !== undefined && targetDateFilter.lte < cutoff
        ? targetDateFilter.lte
        : cutoff
    if (!where.status) {
      where.status = { notIn: ['completed', 'canceled'] }
    }
  }
  if (Object.keys(targetDateFilter).length > 0) {
    where.targetDate = targetDateFilter
  }

  if (filters.q) {
    const q = filters.q.trim()
    if (q) {
      const searchClauses: Prisma.ProjectWhereInput[] = [
        { name: { contains: q, mode: 'insensitive' } },
        { key: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ]
      if (where.OR) {
        where.AND = [{ OR: where.OR }, { OR: searchClauses }]
        delete where.OR
      } else {
        where.OR = searchClauses
      }
    }
  }

  const allOpenTeams = await prisma.team.findMany({
    where: { tenantId, accessMode: 'open', retiredAt: null },
    select: { id: true, key: true, name: true },
    orderBy: { name: 'asc' },
    take: 100,
  })

  // Roll-up filters need progress, so candidates are paged: read a batch,
  // evaluate it, and keep reading until the page is full, candidates run out,
  // or the scan ceiling is hit. `truncated` says whether more may exist.
  const hasRollupFilter =
    filters.maxUpdateAgeDays !== undefined ||
    filters.blocked !== undefined ||
    filters.activeRun !== undefined ||
    filters.failedRun !== undefined ||
    filters.verificationPending !== undefined ||
    filters.docsPending !== undefined
  const parsedCursor = Number.parseInt(options.cursor ?? '0', 10)
  let offset =
    Number.isInteger(parsedCursor) && parsedCursor > 0 ? parsedCursor : 0
  let scanned = 0
  let more = false
  const items: PortfolioProjectItem[] = []
  const availableCustomersSet = new Set<string>()

  while (items.length < PORTFOLIO_PAGE_LIMIT) {
    const batchSize = hasRollupFilter
      ? PORTFOLIO_PAGE_LIMIT
      : PORTFOLIO_PAGE_LIMIT - items.length
    const fetched = await prisma.project.findMany({
      where,
      include: { _count: { select: { members: true } } },
      orderBy: [{ position: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }],
      skip: offset,
      take: batchSize + 1,
    })
    const projectRows = fetched.slice(0, batchSize)
    more = fetched.length > batchSize
    if (projectRows.length === 0) break

    const batch = await evaluatePortfolioBatch(
      tenantId,
      projectRows,
      filters,
      nowSec,
      PORTFOLIO_PAGE_LIMIT - items.length
    )
    for (const customer of batch.customers) availableCustomersSet.add(customer)
    items.push(...batch.items)
    offset += batch.consumed
    scanned += batch.consumed
    if (batch.consumed < projectRows.length) {
      // The page filled inside this batch; the rest is still unread.
      more = true
      break
    }
    if (!more) break
    if (scanned >= PORTFOLIO_SCAN_CEILING) break
  }

  return {
    data: {
      items,
      availableTeams: allOpenTeams,
      availableCustomers: [...availableCustomersSet].sort(),
      appliedFilters: filters,
      truncated: more,
      nextCursor: more ? String(offset) : null,
    },
    error: null,
  }
}

type ProjectRowWithCount = Prisma.ProjectGetPayload<{
  include: { _count: { select: { members: true } } }
}>

/**
 * Bulk evaluation of one candidate batch: fixed query count regardless of
 * batch size. Returns the matching items (at most `room`) and how many
 * candidates were consumed, so the caller can resume exactly after them.
 */
async function evaluatePortfolioBatch(
  tenantId: string,
  projectRows: ProjectRowWithCount[],
  filters: ProjectViewFilter,
  nowSec: number,
  room: number
): Promise<{
  items: PortfolioProjectItem[]
  consumed: number
  customers: string[]
}> {
  const projectIds = projectRows.map((r) => r.id)
  const sampleBlockedWhere = openBlockedProjectIssuesWhere(
    tenantId,
    projectIds[0]!
  )

  const [
    customFieldsByProject,
    projectTeams,
    projectMembers,
    latestUpdates,
    blockedGroups,
    progressMap,
  ] = await Promise.all([
    customFields.listCustomFieldValuesForProjects(tenantId, projectIds),
    prisma.projectTeam.findMany({
      where: {
        tenantId,
        projectId: { in: projectIds },
        team: { is: { accessMode: 'open' } },
      },
      select: {
        projectId: true,
        teamId: true,
        role: true,
        team: { select: { key: true, name: true } },
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.projectMember.findMany({
      where: { tenantId, projectId: { in: projectIds }, userId: { not: null } },
      select: { projectId: true, userId: true },
    }),
    prisma.statusUpdate.groupBy({
      by: ['subjectId'],
      where: {
        tenantId,
        subjectType: 'project',
        subjectId: { in: projectIds },
        deletedAt: null,
        publishedAt: { not: null },
      },
      _max: {
        publishedAt: true,
        createdAt: true,
      },
    }),
    prisma.issue.groupBy({
      by: ['projectId'],
      where: {
        ...sampleBlockedWhere,
        projectId: { in: projectIds },
      },
      _count: { _all: true },
    }),
    getProjectProgressMany(tenantId, projectIds),
  ])

  const teamsByProject = new Map<string, PortfolioTeamBadge[]>()
  for (const pt of projectTeams) {
    const list = teamsByProject.get(pt.projectId) ?? []
    list.push({
      teamId: pt.teamId,
      key: pt.team.key,
      name: pt.team.name,
      role: pt.role as 'lead' | 'contributor',
    })
    teamsByProject.set(pt.projectId, list)
  }

  const membersByProject = new Map<string, Set<string>>()
  for (const pm of projectMembers) {
    if (!pm.userId) continue
    const set = membersByProject.get(pm.projectId) ?? new Set<string>()
    set.add(pm.userId)
    membersByProject.set(pm.projectId, set)
  }

  const lastUpdateByProject = new Map<string, number>()
  for (const u of latestUpdates) {
    const ts = u._max.publishedAt ?? u._max.createdAt
    if (ts !== null && ts !== undefined) {
      lastUpdateByProject.set(u.subjectId, fromDbUnixSeconds(ts))
    }
  }

  const blockedByProject = new Map<string, number>()
  for (const bg of blockedGroups) {
    if (bg.projectId) {
      blockedByProject.set(bg.projectId, bg._count._all)
    }
  }

  const customers = new Set<string>()
  const items: PortfolioProjectItem[] = []
  let consumed = 0

  for (const row of projectRows) {
    if (items.length >= room) break
    consumed += 1
    if (row.customerId) {
      customers.add(row.customerId)
    }
    const serialized = serializeProject(
      row,
      undefined,
      customFieldsByProject.get(row.id) ?? []
    )
    const progress = progressMap.get(row.id)
    if (!progress) continue

    const blockedIssueCount = blockedByProject.get(row.id) ?? 0
    const lastUpdateAt = lastUpdateByProject.get(row.id) ?? null
    const memberSet = membersByProject.get(row.id) ?? new Set<string>()
    if (row.leadUserId) memberSet.add(row.leadUserId)

    // Roll-up server-side filters
    if (filters.maxUpdateAgeDays !== undefined) {
      const minUpdateTimestamp = nowSec - filters.maxUpdateAgeDays * 86400
      if (lastUpdateAt === null || lastUpdateAt < minUpdateTimestamp) {
        continue
      }
    }

    if (filters.blocked === true && blockedIssueCount === 0) {
      continue
    }
    if (filters.blocked === false && blockedIssueCount > 0) {
      continue
    }

    if (filters.activeRun === true && progress.runs.active === 0) {
      continue
    }
    if (filters.activeRun === false && progress.runs.active > 0) {
      continue
    }

    if (filters.failedRun === true && progress.runs.failed === 0) {
      continue
    }
    if (filters.failedRun === false && progress.runs.failed > 0) {
      continue
    }

    const verPendingCount =
      progress.verification.pending + progress.verification.failed
    if (filters.verificationPending === true && verPendingCount === 0) {
      continue
    }
    if (filters.verificationPending === false && verPendingCount > 0) {
      continue
    }

    if (filters.docsPending === true && progress.documentation.pending === 0) {
      continue
    }
    if (filters.docsPending === false && progress.documentation.pending > 0) {
      continue
    }

    items.push({
      project: serialized,
      teams: teamsByProject.get(row.id) ?? [],
      memberUserIds: [...memberSet],
      progress,
      blockedIssueCount,
      lastUpdateAt,
    })
  }

  return { items, consumed, customers: [...customers] }
}

import type {
  ResourceCounts,
  ResourceViewFields,
} from '@876/projects/list-views'
import type { ProjectProgress } from '@876/projects/project-progress'
import { projectViews, type ViewGroup } from '@876/projects/views'

import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import type {
  PrismaWhere,
  ViewFieldBuilder,
  ViewFieldMap,
  ViewSortMap,
} from '../../platform/views/compile.js'
import {
  listCondition,
  ownColumn,
} from '../../platform/views/list-condition.js'
import {
  filterConditions,
  type ListViewParams,
} from '../../platform/views/resolve-list-query.js'
import { openBlockedProjectIssuesWhere } from '../issues/issue-filter-query.js'
import { resolveResourceView, type ListViewer } from '../list-views/index.js'
import * as tenants from '../tenants/index.js'
import type { KnowledgeActor } from '../software/knowledge.actor.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import {
  listCounts,
  viewFields,
  type ListCountsParams,
} from '../../platform/views/list-counts.js'
import { getProjectProgressMany } from './project-progress.service.js'
import { buildWhereClause } from './projects.repository.js'

/** The older list fields, which may not be combined with a view. */
const LEGACY_PROJECT_PARAMS = [
  'status',
  'visibility',
  'lead',
  'memberUserId',
] as const

export const PROJECT_GROUP_COLUMNS = {
  status: 'status',
  health: 'health',
  lead: 'leadUserId',
  customer: 'customerId',
}

export const projectSortMap: ViewSortMap = {
  // The manual order, with newest first among Projects that share a position.
  position: (direction) => [{ position: direction }, { createdAt: 'desc' }],
  name: 'name',
  targetDate: 'targetDate',
  createdAt: 'createdAt',
}

const date = (path: string, nullable: boolean) => ({
  path,
  type: 'date' as const,
  dateStorage: 'unix-seconds' as const,
  nullable,
})

const DONE_STATUSES = ['completed', 'canceled']

/** A yes/no field answered by the IDs of the Projects it is true for. */
function fromIds(ids: readonly string[]): ViewFieldBuilder {
  return ({ value }) => ({
    id: value === false ? { notIn: [...ids] } : { in: [...ids] },
  })
}

/** Which run, verification or docs roll-up a field asks about. */
const PROGRESS_FIELDS: Record<string, (progress: ProjectProgress) => number> = {
  activeRun: (progress) => progress.runs.active,
  failedRun: (progress) => progress.runs.failed,
  verificationPending: (progress) =>
    progress.verification.pending + progress.verification.failed,
  docsPending: (progress) => progress.documentation.pending,
}

/** A team filter only matches open Teams, so a private Team reveals nothing. */
const teamCondition =
  (tenantId: string): ViewFieldBuilder =>
  ({ operator, value }) => {
    const open = { tenantId, team: { is: { accessMode: 'open' } } }
    const teamId = Array.isArray(value)
      ? { teamId: { in: value as string[] } }
      : {}
    const match = { ...open, ...teamId }
    return operator === 'has-none' ||
      operator === 'is-none-of' ||
      operator === 'is-empty'
      ? { teams: { none: match } }
      : { teams: { some: match } }
  }

/** A member is the lead or anyone on the Project. */
const memberCondition: ViewFieldBuilder = ({ operator, value }) => {
  const ids = Array.isArray(value) ? (value as string[]) : undefined
  const userId = ids ? { in: ids } : { not: null }
  const match = {
    OR: [{ leadUserId: userId }, { members: { some: { userId } } }],
  }
  const excluded =
    operator === 'has-none' ||
    operator === 'is-none-of' ||
    operator === 'is-empty'
  if (!excluded) return match
  return {
    AND: [
      ids
        ? { OR: [{ leadUserId: null }, { leadUserId: { notIn: ids } }] }
        : { leadUserId: null },
      { members: { none: { userId } } },
    ],
  }
}

/**
 * The fields a Project view filters by. Roll-ups that a query cannot express
 * are read first, and only when the filter asks about them.
 */
export async function projectFieldMap(
  tenantId: string,
  filter: ViewGroup | undefined,
  now = nowUnixSeconds()
): Promise<ViewFieldMap> {
  const conditions = filterConditions(filter)
  const asks = (field: string) =>
    conditions.some((condition) => condition.field === field)

  const rollups: Record<string, ViewFieldBuilder> = {}
  const progressFields = Object.keys(PROGRESS_FIELDS).filter(asks)
  if (progressFields.length > 0) {
    const projects = await prisma.project.findMany({
      where: { tenantId },
      select: { id: true },
    })
    const progress = [
      ...(await getProjectProgressMany(
        tenantId,
        projects.map((project) => project.id)
      )),
    ]
    for (const field of progressFields)
      rollups[field] = fromIds(
        progress
          .filter(([, value]) => PROGRESS_FIELDS[field]!(value) > 0)
          .map(([id]) => id)
      )
  }

  // Each "within N days" condition has its own cut-off.
  const updatedSince = new Map<number, string[]>()
  for (const condition of conditions) {
    if (condition.field !== 'updatedWithinDays') continue
    const days = condition.value
    if (typeof days !== 'number' || updatedSince.has(days)) continue
    const rows = await prisma.statusUpdate.findMany({
      where: {
        tenantId,
        subjectType: 'project',
        deletedAt: null,
        publishedAt: { gte: toDbUnixSeconds(now - days * 86_400) },
      },
      select: { subjectId: true },
      distinct: ['subjectId'],
    })
    updatedSince.set(
      days,
      rows.map((row) => row.subjectId)
    )
  }

  // The same "blocked" rule as one Project's, for every Project at once.
  const blockedIssue = openBlockedProjectIssuesWhere(tenantId, '') as Record<
    string,
    unknown
  >
  delete blockedIssue.projectId
  const late: Prisma.ProjectWhereInput = {
    targetDate: { not: null, lt: toDbUnixSeconds(now) },
    status: { notIn: DONE_STATUSES },
  }
  const onTime: Prisma.ProjectWhereInput = {
    OR: [
      { targetDate: null },
      { targetDate: { gte: toDbUnixSeconds(now) } },
      { status: { in: DONE_STATUSES } },
    ],
  }

  return {
    name: { path: 'name', type: 'text' },
    status: { path: 'status' },
    health: { path: 'health' },
    lead: listCondition(ownColumn, 'leadUserId', true),
    team: teamCondition(tenantId),
    member: memberCondition,
    customer: listCondition(ownColumn, 'customerId', true),
    targetDate: date('targetDate', true),
    createdAt: date('createdAt', false),
    updatedWithinDays: ({ value }) => ({
      id: { in: updatedSince.get(value as number) ?? [] },
    }),
    overdue: ({ value }) => (value === false ? onTime : late) as PrismaWhere,
    blocked: ({ value }) => ({
      issues: value === false ? { none: blockedIssue } : { some: blockedIssue },
    }),
    ...rollups,
  }
}

export function resolveProjectView(
  organizationId: string,
  tenantId: string,
  query: Record<string, unknown> & ListViewParams,
  viewer: ListViewer
) {
  return resolveResourceView({
    organizationId,
    tenantId,
    resource: projectViews,
    sortMap: projectSortMap,
    fieldMap: (filter) => projectFieldMap(tenantId, filter),
    query,
    legacy: LEGACY_PROJECT_PARAMS,
    viewer,
  })
}

/** What narrows a Project list apart from its view. */
export type ProjectScope = {
  q?: string
  includeArchived?: boolean
  excludeIds?: string[]
}

export function projectViewWhere(
  tenantId: string,
  scope: ProjectScope,
  viewWhere: PrismaWhere
): Prisma.ProjectWhereInput {
  return {
    AND: [
      buildWhereClause(tenantId, scope),
      viewWhere as Prisma.ProjectWhereInput,
    ],
  }
}

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

async function scopeFor(
  organizationId: string,
  actor: KnowledgeActor | undefined
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return null
  const excludeIds = actor
    ? await (
        await import('../software/project-access.js')
      ).hiddenProjectIds(tenant.id, actor)
    : []
  return { tenantId: tenant.id, excludeIds }
}

export async function projectCounts(
  organizationId: string,
  query: ListCountsParams & { q?: string },
  viewer: ListViewer,
  actor?: KnowledgeActor
): Promise<Result<ResourceCounts>> {
  const scope = await scopeFor(organizationId, actor)
  if (!scope)
    return { data: null, error: getError('projects/tenant-not-found') }

  return listCounts({
    resource: projectViews,
    params: query,
    groupColumns: PROJECT_GROUP_COLUMNS,
    resolve: async (params) => {
      const view = await resolveProjectView(
        organizationId,
        scope.tenantId,
        {
          ...params,
          view: params.view ?? `system:${projectViews.defaultView}`,
        },
        viewer
      )
      if (view.error !== null) return view
      return {
        data: projectViewWhere(
          scope.tenantId,
          { q: query.q, excludeIds: scope.excludeIds },
          view.data!.where
        ) as PrismaWhere,
        error: null,
      }
    },
    countAll: (wheres) =>
      Promise.all(wheres.map((where) => prisma.project.count({ where }))),
    countBy: async (column, where) => {
      const rows = (await prisma.project.groupBy({
        by: [column as 'status'],
        where,
        _count: { _all: true },
      })) as unknown as Array<
        Record<string, unknown> & { _count: { _all: number } }
      >
      return rows.map((row) => ({ value: row[column], count: row._count._all }))
    },
  })
}

export async function projectViewFields(
  organizationId: string,
  actor?: KnowledgeActor
): Promise<Result<ResourceViewFields>> {
  const scope = await scopeFor(organizationId, actor)
  if (!scope)
    return { data: null, error: getError('projects/tenant-not-found') }
  const teams = await prisma.team.findMany({
    where: { tenantId: scope.tenantId, accessMode: 'open', retiredAt: null },
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  })
  return {
    data: viewFields(projectViews, {
      team: teams.map((team) => ({ value: team.id, label: team.name })),
    }),
    error: null,
  }
}

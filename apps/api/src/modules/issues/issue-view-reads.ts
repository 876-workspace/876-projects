import { issueViews } from '@876/projects/views'
import type {
  ResourceCounts,
  ResourceViewFields,
} from '@876/projects/list-views'

import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { PrismaWhere } from '../../platform/views/compile.js'
import {
  listCounts,
  viewFields,
  type ListCountsParams,
} from '../../platform/views/list-counts.js'
import type { ListViewer } from '../list-views/index.js'
import * as tenants from '../tenants/index.js'
import { ISSUE_GROUP_COLUMNS } from './issue-view-fields.js'
import { resolveIssueView } from './issue-view-query.js'
import { buildWhereClause } from './issues.repository.js'

/** What an Issue list request may see, shared by the list and its counts. */
export type IssueReadScope = {
  readableProjectIds?: readonly string[]
  readableTeamIds?: readonly string[]
  allowUnassignedWorkspace?: boolean
  requireTeam?: boolean
}

export type IssueCountsQuery = ListCountsParams & {
  q?: string
  project?: string
  team?: string
  include_archived?: 'true' | 'false'
}

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

export async function counts(
  organizationId: string,
  query: IssueCountsQuery,
  scope: IssueReadScope,
  viewer: ListViewer
): Promise<Result<ResourceCounts>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const tenantId = tenant.id

  return listCounts({
    resource: issueViews,
    params: query,
    groupColumns: ISSUE_GROUP_COLUMNS,
    resolve: async (params) => {
      const match = await resolveIssueView({
        organizationId,
        tenantId,
        query: {
          ...params,
          view: params.view ?? `system:${issueViews.defaultView}`,
        },
        viewer,
      })
      if (match.error !== null) return match
      return {
        data: buildWhereClause(tenantId, {
          ...scope,
          q: query.q,
          project: query.project,
          team: query.team,
          includeArchived:
            query.include_archived === 'true' || match.data!.includesArchived,
          viewWhere: match.data!.where,
        }) as PrismaWhere,
        error: null,
      }
    },
    countAll: (wheres) =>
      Promise.all(wheres.map((where) => prisma.issue.count({ where }))),
    countBy: (column, where) => countByColumn(column, where),
  })
}

async function countByColumn(column: string, where: PrismaWhere) {
  const rows = (await prisma.issue.groupBy({
    by: [column === 'category' ? 'workflowStateId' : (column as 'status')],
    where,
    _count: { _all: true },
  })) as unknown as Array<
    Record<string, unknown> & { _count: { _all: number } }
  >

  if (column !== 'category')
    return rows.map((row) => ({ value: row[column], count: row._count._all }))

  // A category is read from the workflow state, so states are summed into it.
  const ids = rows.flatMap((row) =>
    typeof row.workflowStateId === 'string' ? [row.workflowStateId] : []
  )
  const states = await prisma.workflowState.findMany({
    where: { id: { in: ids } },
    select: { id: true, category: true },
  })
  const categories = new Map(states.map((state) => [state.id, state.category]))
  const totals = new Map<string | null, number>()
  for (const row of rows) {
    const value = categories.get(row.workflowStateId as string) ?? null
    totals.set(value, (totals.get(value) ?? 0) + row._count._all)
  }
  return [...totals].map(([value, count]) => ({ value, count }))
}

const named = (rows: Array<{ id: string; name: string }>) =>
  rows.map((row) => ({ value: row.id, label: row.name }))

/** By key, keeping the first name: Teams repeat the same keys. */
function byKey(rows: Array<{ key: string; name: string }>) {
  const options = new Map<string, string>()
  for (const row of rows)
    if (!options.has(row.key)) options.set(row.key, row.name)
  return [...options].map(([value, label]) => ({ value, label }))
}

/** The Issue fields a view may filter by, with this organization's values. */
export async function fields(
  organizationId: string,
  scope: IssueReadScope
): Promise<Result<ResourceViewFields>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const tenantId = tenant.id

  const projects = scope.readableProjectIds
    ? { in: [...scope.readableProjectIds] }
    : undefined
  const teams = scope.readableTeamIds
    ? { in: [...scope.readableTeamIds] }
    : undefined
  const inProjects = projects ? { projectId: projects } : {}
  const select = { id: true, name: true }
  const orderBy = { name: 'asc' as const }

  const [states, types, project, team, goal, cycle, release, label] =
    await Promise.all([
      prisma.workflowState.findMany({
        where: {
          tenantId,
          archivedAt: null,
          ...(teams ? { OR: [{ teamId: null }, { teamId: teams }] } : {}),
        },
        orderBy: { position: 'asc' },
        select: { key: true, name: true },
      }),
      prisma.workItemType.findMany({
        where: { tenantId, archivedAt: null },
        orderBy,
        select: { key: true, name: true },
      }),
      prisma.project.findMany({
        where: {
          tenantId,
          archivedAt: null,
          ...(projects ? { id: projects } : {}),
        },
        orderBy,
        select,
      }),
      prisma.team.findMany({
        where: { tenantId, ...(teams ? { id: teams } : {}) },
        orderBy,
        select,
      }),
      prisma.goal.findMany({
        where: { tenantId, deletedAt: null, ...inProjects },
        orderBy,
        select,
      }),
      prisma.cycle.findMany({
        where: {
          tenantId,
          deletedAt: null,
          ...(projects
            ? { OR: [{ projectId: null }, { projectId: projects }] }
            : {}),
          ...(teams
            ? { AND: [{ OR: [{ teamId: null }, { teamId: teams }] }] }
            : {}),
        },
        orderBy,
        select,
      }),
      prisma.release.findMany({
        where: { tenantId, ...inProjects },
        orderBy,
        select,
      }),
      prisma.label.findMany({
        where: { tenantId, archivedAt: null },
        orderBy,
        select,
      }),
    ])

  return {
    data: viewFields(issueViews, {
      status: byKey(states),
      type: byKey(types),
      project: named(project),
      team: named(team),
      goal: named(goal),
      cycle: named(cycle),
      release: named(release),
      label: named(label),
    }),
    error: null,
  }
}

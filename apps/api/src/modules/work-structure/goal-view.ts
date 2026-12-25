import type {
  ResourceCounts,
  ResourceViewFields,
} from '@876/projects/list-views'
import { goalViews } from '@876/projects/views'

import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import type {
  PrismaWhere,
  ViewFieldMap,
  ViewSortMap,
} from '../../platform/views/compile.js'
import {
  listCondition,
  ownColumn,
} from '../../platform/views/list-condition.js'
import {
  listCounts,
  viewFields,
  type ListCountsParams,
} from '../../platform/views/list-counts.js'
import type { ListViewParams } from '../../platform/views/resolve-list-query.js'
import { resolveResourceView, type ListViewer } from '../list-views/index.js'
import * as tenants from '../tenants/index.js'

/** The older list fields, which may not be combined with a view. */
const LEGACY_GOAL_PARAMS = ['status', 'ownerUserId'] as const

const date = (path: string, nullable: boolean) => ({
  path,
  type: 'date' as const,
  dateStorage: 'unix-seconds' as const,
  nullable,
})

export const goalFieldMap: ViewFieldMap = {
  name: { path: 'name', type: 'text' },
  status: { path: 'status' },
  project: listCondition(ownColumn, 'projectId', false),
  team: listCondition(ownColumn, 'teamId', true),
  owner: listCondition(ownColumn, 'ownerUserId', true),
  targetDate: date('targetDate', true),
  createdAt: date('createdAt', false),
}

export const goalSortMap: ViewSortMap = {
  createdAt: 'createdAt',
  name: 'name',
  targetDate: 'targetDate',
}

const GROUP_COLUMNS = {
  status: 'status',
  project: 'projectId',
  team: 'teamId',
  owner: 'ownerUserId',
}

/** What narrows a Goal list apart from its view. */
export type GoalScope = {
  q?: string
  projectId?: string
  teamId?: string
  readableProjectIds?: readonly string[]
}

export function goalViewWhere(
  tenantId: string,
  scope: GoalScope,
  viewWhere: PrismaWhere
): Prisma.GoalWhereInput {
  const contains = { contains: scope.q, mode: 'insensitive' as const }
  return {
    tenantId,
    deletedAt: null,
    ...(scope.projectId ? { projectId: scope.projectId } : {}),
    ...(scope.teamId ? { teamId: scope.teamId } : {}),
    AND: [
      ...(scope.readableProjectIds
        ? [{ projectId: { in: [...scope.readableProjectIds] } }]
        : []),
      ...(scope.q
        ? [
            {
              OR: [
                { name: contains },
                { key: contains },
                { summary: contains },
              ],
            },
          ]
        : []),
      viewWhere as Prisma.GoalWhereInput,
    ],
  }
}

export function resolveGoalView(
  organizationId: string,
  tenantId: string,
  query: Record<string, unknown> & ListViewParams,
  viewer: ListViewer
) {
  return resolveResourceView({
    organizationId,
    tenantId,
    resource: goalViews,
    sortMap: goalSortMap,
    fieldMap: () => goalFieldMap,
    query,
    legacy: LEGACY_GOAL_PARAMS,
    viewer,
  })
}

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

export async function goalCounts(
  organizationId: string,
  query: ListCountsParams & GoalScope,
  viewer: ListViewer
): Promise<Result<ResourceCounts>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  return listCounts({
    resource: goalViews,
    params: query,
    groupColumns: GROUP_COLUMNS,
    resolve: async (params) => {
      const view = await resolveGoalView(
        organizationId,
        tenant.id,
        { ...params, view: params.view ?? `system:${goalViews.defaultView}` },
        viewer
      )
      if (view.error !== null) return view
      return {
        data: goalViewWhere(tenant.id, query, view.data!.where) as PrismaWhere,
        error: null,
      }
    },
    countAll: (wheres) =>
      Promise.all(wheres.map((where) => prisma.goal.count({ where }))),
    countBy: async (column, where) => {
      const rows = (await prisma.goal.groupBy({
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

export async function goalViewFields(
  organizationId: string,
  readable: {
    projectIds: readonly string[] | undefined
    teamIds: readonly string[] | undefined
  }
): Promise<Result<ResourceViewFields>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const tenantId = tenant.id
  const select = { id: true, name: true }
  const orderBy = { name: 'asc' as const }
  const [projects, teams] = await Promise.all([
    prisma.project.findMany({
      where: {
        tenantId,
        archivedAt: null,
        ...(readable.projectIds
          ? { id: { in: [...readable.projectIds] } }
          : {}),
      },
      orderBy,
      select,
    }),
    prisma.team.findMany({
      where: {
        tenantId,
        ...(readable.teamIds ? { id: { in: [...readable.teamIds] } } : {}),
      },
      orderBy,
      select,
    }),
  ])
  const named = (rows: Array<{ id: string; name: string }>) =>
    rows.map((row) => ({ value: row.id, label: row.name }))
  return {
    data: viewFields(goalViews, {
      project: named(projects),
      team: named(teams),
    }),
    error: null,
  }
}

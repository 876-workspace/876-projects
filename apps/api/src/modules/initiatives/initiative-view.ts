import type {
  ResourceCounts,
  ResourceViewFields,
} from '@876/projects/list-views'
import { initiativeViews, type ViewGroup } from '@876/projects/views'

import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import type {
  ViewFieldBuilder,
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
import {
  filterConditions,
  type ListViewParams,
} from '../../platform/views/resolve-list-query.js'
import { resolveResourceView, type ListViewer } from '../list-views/index.js'
import * as tenants from '../tenants/index.js'

/** The older list fields, which may not be combined with a view. */
const LEGACY_INITIATIVE_PARAMS = [
  'status',
  'health',
  'priority',
  'ownerUserId',
  'leadTeamId',
  'labelId',
  'targetDateFrom',
  'targetDateTo',
] as const

const GROUP_COLUMNS = {
  status: 'status',
  health: 'health',
  priority: 'priority',
}

export const initiativeSortMap: ViewSortMap = {
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
  name: 'name',
  targetDate: 'targetDate',
}

const date = (path: string, nullable: boolean) => ({
  path,
  type: 'date' as const,
  dateStorage: 'unix-seconds' as const,
  nullable,
})

/** Initiative IDs carrying any of the Labels, or any Label when none given. */
async function labelledIds(tenantId: string, labelIds: string[] | undefined) {
  const rows = await prisma.entityLabel.findMany({
    where: {
      tenantId,
      subjectType: 'initiative',
      // A label group matches any of its children.
      ...(labelIds
        ? {
            label: {
              OR: [{ id: { in: labelIds } }, { parentId: { in: labelIds } }],
            },
          }
        : {}),
    },
    select: { subjectId: true },
    distinct: ['subjectId'],
  })
  return rows.map((row) => row.subjectId)
}

const labelKey = (value: unknown) =>
  Array.isArray(value) ? value.join('\n') : ''

/** Labels live in their own table, so their Initiatives are read first. */
export async function initiativeFieldMap(
  tenantId: string,
  filter: ViewGroup | undefined
): Promise<ViewFieldMap> {
  const labelled = new Map<string, string[]>()
  for (const condition of filterConditions(filter)) {
    if (condition.field !== 'label') continue
    const key = labelKey(condition.value)
    if (!labelled.has(key))
      labelled.set(
        key,
        await labelledIds(
          tenantId,
          Array.isArray(condition.value)
            ? (condition.value as string[])
            : undefined
        )
      )
  }

  const label: ViewFieldBuilder = ({ operator, value }) => {
    const ids = labelled.get(labelKey(value)) ?? []
    const excluded =
      operator === 'has-none' ||
      operator === 'is-none-of' ||
      operator === 'is-empty'
    return { id: excluded ? { notIn: ids } : { in: ids } }
  }

  return {
    name: { path: 'name', type: 'text' },
    status: { path: 'status' },
    health: { path: 'health' },
    priority: { path: 'priority' },
    owner: listCondition(ownColumn, 'ownerUserId', true),
    leadTeam: listCondition(ownColumn, 'leadTeamId', true),
    label,
    targetDate: date('targetDate', true),
    createdAt: date('createdAt', false),
    updatedAt: date('updatedAt', false),
  }
}

export function resolveInitiativeView(
  organizationId: string,
  tenantId: string,
  query: Record<string, unknown> & ListViewParams,
  viewer: ListViewer
) {
  return resolveResourceView({
    organizationId,
    tenantId,
    resource: initiativeViews,
    sortMap: initiativeSortMap,
    fieldMap: (filter) => initiativeFieldMap(tenantId, filter),
    query,
    legacy: LEGACY_INITIATIVE_PARAMS,
    viewer,
  })
}

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }

export async function initiativeCounts(
  organizationId: string,
  query: ListCountsParams & { q?: string },
  viewer: ListViewer
): Promise<Result<ResourceCounts>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  return listCounts({
    resource: initiativeViews,
    params: query,
    groupColumns: GROUP_COLUMNS,
    resolve: async (params) => {
      const view = await resolveInitiativeView(
        organizationId,
        tenant.id,
        {
          ...params,
          view: params.view ?? `system:${initiativeViews.defaultView}`,
        },
        viewer
      )
      if (view.error !== null) return view
      return {
        data: {
          AND: [
            {
              tenantId: tenant.id,
              archivedAt: null,
              ...(query.q
                ? { name: { contains: query.q, mode: 'insensitive' } }
                : {}),
            },
            view.data!.where,
          ],
        },
        error: null,
      }
    },
    countAll: (wheres) =>
      Promise.all(wheres.map((where) => prisma.initiative.count({ where }))),
    countBy: async (column, where) => {
      const rows = (await prisma.initiative.groupBy({
        by: [column as 'status'],
        where: where as Prisma.InitiativeWhereInput,
        _count: { _all: true },
      })) as unknown as Array<
        Record<string, unknown> & { _count: { _all: number } }
      >
      return rows.map((row) => ({ value: row[column], count: row._count._all }))
    },
  })
}

export async function initiativeViewFields(
  organizationId: string,
  /** The Teams the caller may read, or undefined for all of them. */
  readableTeamIds: readonly string[] | undefined
): Promise<Result<ResourceViewFields>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const tenantId = tenant.id
  const select = { id: true, name: true }
  const orderBy = { name: 'asc' as const }
  const [teams, labels] = await Promise.all([
    prisma.team.findMany({
      where: {
        tenantId,
        ...(readableTeamIds ? { id: { in: [...readableTeamIds] } } : {}),
      },
      orderBy,
      select,
    }),
    prisma.label.findMany({
      where: { tenantId, archivedAt: null },
      orderBy,
      select,
    }),
  ])
  const named = (rows: Array<{ id: string; name: string }>) =>
    rows.map((row) => ({ value: row.id, label: row.name }))
  return {
    data: viewFields(initiativeViews, {
      leadTeam: named(teams),
      label: named(labels),
    }),
    error: null,
  }
}

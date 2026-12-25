import type { InitiativeListRow } from '@876/projects/contracts'
import { initiativeViews, type ViewGroup } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import type {
  ViewFieldBuilder,
  ViewFieldMap,
} from '../../platform/views/compile.js'
import {
  archivedCondition,
  dateColumn,
  listCondition,
  ownColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import { filterConditions } from '../../platform/views/resolve-list-query.js'
import { requestTeams, teamOptions } from '../list-views/request-teams.js'
import {
  resourceListHandlers,
  type ListRequest,
} from '../list-views/resource-list.js'
import { getRequestProjectAccessScope } from '../software/project-access.js'
import { getInitiativeRollups } from './initiative-rollup.service.js'
import { serializeInitiative } from './initiatives.serializers.js'
import { cadenceStatesFor } from './initiatives.service.js'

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
async function initiativeFieldMap(
  { tenantId, res }: ListRequest,
  filter: ViewGroup | undefined
): Promise<ViewFieldMap> {
  const access = getRequestProjectAccessScope(res)
  const readable =
    access && !access.unrestricted ? access.readableIds : undefined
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
    parent: listCondition(ownColumn, 'parentInitiativeId', true),
    // An Initiative holds a Project when a link joins the two. A Project the
    // caller may not read is never confirmed.
    project: ({ operator, value }) => {
      const ids = Array.isArray(value) ? (value as string[]) : undefined
      const link = {
        AND: [
          ids ? { projectId: { in: ids } } : {},
          readable ? { projectId: { in: [...readable] } } : {},
        ],
      }
      return operator === 'has-none' || operator === 'is-empty'
        ? { projects: { none: link } }
        : { projects: { some: link } }
    },
    status: { path: 'status' },
    health: { path: 'health' },
    priority: { path: 'priority' },
    owner: listCondition(ownColumn, 'ownerUserId', true),
    leadTeam: listCondition(ownColumn, 'leadTeamId', true),
    label,
    targetDate: dateColumn('targetDate', true),
    createdAt: dateColumn('createdAt'),
    updatedAt: dateColumn('updatedAt'),
    archived: archivedCondition,
  }
}

/** Initiatives of the organization, with their rollups in one call a page. */
export const initiativeList = resourceListHandlers<object, InitiativeListRow>({
  resource: initiativeViews,
  archives: true,
  model: () => prisma.initiative,
  where: async ({ tenantId }, { q }) => ({
    data: { AND: [{ tenantId }, searchColumns(q, 'name')] },
    error: null,
  }),
  fieldMap: initiativeFieldMap,
  sortMap: {
    createdAt: 'createdAt',
    updatedAt: 'updatedAt',
    name: 'name',
    targetDate: 'targetDate',
  },
  groups: {
    status: 'status',
    health: 'health',
    priority: 'priority',
    owner: 'ownerUserId',
    leadTeam: 'leadTeamId',
  },
  async options(request) {
    const [leadTeam, labels] = await Promise.all([
      teamOptions(request),
      prisma.label.findMany({
        where: { tenantId: request.tenantId, archivedAt: null },
        orderBy: { name: 'asc' },
        select: { id: true, name: true },
      }),
    ])
    return {
      leadTeam,
      label: labels.map(({ id, name }) => ({ value: id, label: name })),
    }
  },
  async items(request, ids) {
    const { tenantId, res } = request
    const [rows, rollups, teams] = await Promise.all([
      prisma.initiative.findMany({ where: { tenantId, id: { in: ids } } }),
      getInitiativeRollups(tenantId, ids, getRequestProjectAccessScope(res)),
      requestTeams(request),
    ])
    const cadence = await cadenceStatesFor(tenantId, rows)
    return rows.map((row) => ({
      ...(serializeInitiative(row, cadence.get(row.id)) as InitiativeListRow),
      leadTeamName: row.leadTeamId ? (teams.get(row.leadTeamId) ?? null) : null,
      rollup: rollups.get(row.id) ?? null,
    }))
  },
})

import type { TeamListRow } from '@876/projects/contracts'
import { teamViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import {
  dateColumn,
  listCondition,
  ownColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import {
  resourceListHandlers,
  type ListRequest,
} from '../list-views/resource-list.js'
import { teamContext } from './teams.controller.js'
import { visibleTeamsWhere } from './teams.repository.js'
import { serializeTeam } from './teams.serializers.js'

/** Teams the caller may know about, whether in use or retired. */
const visible = ({ res }: ListRequest) => {
  const { tenantId, membershipId, memberType } = teamContext(res).principal
  return visibleTeamsWhere(tenantId, membershipId, memberType === 'member')
}

export const teamList = resourceListHandlers<object, TeamListRow>({
  resource: teamViews,
  model: () => prisma.team,
  where: async (request, { q }) => ({
    data: {
      AND: [await visible(request), searchColumns(q, 'name', 'key', 'slug')],
    },
    error: null,
  }),
  fieldMap: () => ({
    name: { path: 'name', type: 'text' },
    key: { path: 'key', type: 'text' },
    status: { path: 'status' },
    access: { path: 'accessMode' },
    parent: listCondition(ownColumn, 'parentTeamId', true),
    createdAt: dateColumn('createdAt'),
  }),
  sortMap: { name: 'name', key: 'key', createdAt: 'createdAt' },
  groups: { status: 'status', access: 'accessMode' },
  async options(request) {
    const teams = await prisma.team.findMany({
      where: await visible(request),
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    })
    return {
      parent: teams.map(({ id, name }) => ({ value: id, label: name })),
    }
  },
  async items(request, ids) {
    const seen = await visible(request)
    const rows = await prisma.team.findMany({
      where: { tenantId: request.tenantId, id: { in: ids } },
      include: {
        _count: {
          select: { memberships: { where: { status: 'active' } } },
        },
      },
    })
    const parents = await prisma.team.findMany({
      where: {
        AND: [
          seen,
          { id: { in: rows.flatMap((row) => row.parentTeamId ?? []) } },
        ],
      },
      select: { id: true, name: true },
    })
    return rows.map((row) => ({
      ...serializeTeam(row),
      parentTeamName:
        parents.find((parent) => parent.id === row.parentTeamId)?.name ?? null,
      memberCount: row._count.memberships,
    }))
  },
})

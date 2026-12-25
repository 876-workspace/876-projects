import type { ReleaseListRow } from '@876/projects/contracts'
import { releaseViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import {
  dateColumn,
  listCondition,
  ownColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import {
  PROJECT_SCOPE,
  projectMatch,
  type ProjectScopeQuery,
} from '../list-views/project-scope.js'
import { resourceListHandlers } from '../list-views/resource-list.js'
import { latestSucceeded } from './deployments.repository.js'
import { serializeRelease } from './releases.serializers.js'

const emptyLast = (column: string) => (direction: 'asc' | 'desc') => [
  { [column]: { sort: direction, nulls: 'last' } },
]

/** The releases of one Project; the request must name it. */
export const releaseList = resourceListHandlers<
  ProjectScopeQuery,
  ReleaseListRow
>({
  resource: releaseViews,
  scope: PROJECT_SCOPE,
  model: () => prisma.release,
  async where(request, query) {
    const project = await projectMatch(request, query, { required: true })
    if (project.error !== null) return project
    return {
      data: {
        AND: [
          { tenantId: request.tenantId, ...project.data },
          searchColumns(query.q, 'version', 'name', 'description', 'tag'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    version: { path: 'version', type: 'text' },
    status: { path: 'status' },
    channel: { path: 'channel' },
    unit: listCondition(ownColumn, 'releaseUnitId', false),
    releaseDate: dateColumn('releaseDate', true),
    releasedAt: dateColumn('releasedAt', true),
    createdAt: dateColumn('createdAt'),
  }),
  sortMap: {
    createdAt: 'createdAt',
    releasedAt: emptyLast('releasedAt'),
    releaseDate: emptyLast('releaseDate'),
  },
  groups: { status: 'status', channel: 'channel', unit: 'releaseUnitId' },
  async options(request, query) {
    const project = await projectMatch(request, query)
    if (project.error !== null) return { unit: [] }
    const units = await prisma.releaseUnit.findMany({
      where: { tenantId: request.tenantId, ...project.data },
      orderBy: { softwareEntity: { name: 'asc' } },
      select: { id: true, softwareEntity: { select: { name: true } } },
    })
    return {
      unit: units.map(({ id, softwareEntity }) => ({
        value: id,
        label: softwareEntity.name,
      })),
    }
  },
  async items({ tenantId }, ids) {
    const rows = await prisma.release.findMany({
      where: { tenantId, id: { in: ids } },
      include: {
        releaseUnit: { select: { softwareEntity: { select: { name: true } } } },
        _count: { select: { changeEntries: true } },
      },
    })
    const live = await Promise.all(
      [...new Set(rows.map((row) => row.releaseUnitId))].map((unitId) =>
        latestSucceeded(tenantId, unitId, 'production')
      )
    )
    return rows.map(({ releaseUnit, _count, ...release }) => ({
      ...serializeRelease(release),
      unitName: releaseUnit.softwareEntity.name,
      changeCount: _count.changeEntries,
      production: live.flatMap((deployment) =>
        deployment?.releaseId === release.id
          ? [deployment.edition === 'none' ? 'Live' : deployment.edition]
          : []
      ),
    })) as ReleaseListRow[]
  },
})

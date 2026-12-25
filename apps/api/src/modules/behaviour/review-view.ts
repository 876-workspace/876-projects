import type { ReviewListRow } from '@876/projects/contracts'
import { reviewViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type { PrismaWhere } from '../../platform/views/compile.js'
import {
  dateColumn,
  derivedCondition,
  derivedCounts,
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

/** A change stays open until a person has reviewed it. */
const STATUSES: Record<string, PrismaWhere> = {
  open: { reviewedAt: null },
  resolved: { reviewedAt: { not: null } },
}

/** Behaviour changes to review, across the organization or in one Project. */
export const reviewList = resourceListHandlers<
  ProjectScopeQuery,
  ReviewListRow
>({
  resource: reviewViews,
  scope: PROJECT_SCOPE,
  model: () => prisma.behaviourChange,
  async where(request, query) {
    const project = await projectMatch(request, query)
    if (project.error !== null) return project
    return {
      data: {
        AND: [
          {
            tenantId: request.tenantId,
            ...project.data,
            project: { is: { archivedAt: null } },
          },
          searchColumns(query.q, 'summary', 'before', 'after'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    summary: { path: 'summary', type: 'text' },
    status: derivedCondition(STATUSES),
    category: { path: 'category' },
    risk: { path: 'risk' },
    surprised: { path: 'surprised', type: 'boolean' },
    project: listCondition(ownColumn, 'projectId', false),
    reviewer: listCondition(ownColumn, 'reviewedByUserId', true),
    createdAt: dateColumn('createdAt'),
    reviewedAt: dateColumn('reviewedAt', true),
  }),
  sortMap: {
    createdAt: 'createdAt',
    reviewedAt: (direction) => [
      { reviewedAt: { sort: direction, nulls: 'last' } },
    ],
  },
  groups: {
    status: derivedCounts(STATUSES, (where) =>
      prisma.behaviourChange.count({ where })
    ),
    category: 'category',
    risk: 'risk',
    project: 'projectId',
  },
  async items({ tenantId }, ids) {
    const rows = await prisma.behaviourChange.findMany({
      where: { tenantId, id: { in: ids } },
      include: {
        project: { select: { name: true } },
        entity: { select: { id: true, name: true } },
        issue: { select: { id: true, identifier: true, title: true } },
      },
    })
    return rows.map((row) => ({
      id: row.id,
      summary: row.summary,
      category: row.category,
      risk: row.risk as ReviewListRow['risk'],
      surprised: row.surprised,
      projectId: row.projectId,
      projectName: row.project.name,
      module: row.entity,
      issue: row.issue,
      reviewedByUserId: row.reviewedByUserId,
      reviewedAt: nullableFromDbUnixSeconds(row.reviewedAt),
      createdAt: fromDbUnixSeconds(row.createdAt),
    }))
  },
})

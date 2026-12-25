import type { DecisionListRow } from '@876/projects/contracts'
import { decisionViews } from '@876/projects/views'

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
import {
  decisionRows,
  projectDecisionsWhere,
} from './delivery.decision-inbox.js'

/** The decisions of one Project; the request must name it. */
export const decisionList = resourceListHandlers<
  ProjectScopeQuery,
  DecisionListRow
>({
  resource: decisionViews,
  scope: PROJECT_SCOPE,
  model: () => prisma.decision,
  async where(request, query) {
    const project = await projectMatch(request, query, { required: true })
    if (project.error !== null) return project
    return {
      data: {
        AND: [
          { tenantId: request.tenantId },
          projectDecisionsWhere(project.data.projectId as string),
          searchColumns(query.q, 'title', 'bodyMarkdown', 'sourceRef'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    title: { path: 'title', type: 'text' },
    status: { path: 'status' },
    category: { path: 'category', nullable: true },
    plan: listCondition(ownColumn, 'planId', true),
    decidedAt: dateColumn('decidedAt', true),
    createdAt: dateColumn('createdAt'),
  }),
  sortMap: {
    createdAt: 'createdAt',
    decidedAt: (direction) => [
      { decidedAt: { sort: direction, nulls: 'last' } },
    ],
    number: (direction) => [{ number: { sort: direction, nulls: 'last' } }],
    title: 'title',
  },
  groups: { status: 'status', category: 'category', plan: 'planId' },
  async options(request, query) {
    const project = await projectMatch(request, query)
    if (project.error !== null) return { plan: [] }
    const plans = await prisma.plan.findMany({
      where: {
        tenantId: request.tenantId,
        ...project.data,
        decisions: { some: {} },
      },
      orderBy: { title: 'asc' },
      select: { id: true, title: true },
    })
    return { plan: plans.map(({ id, title }) => ({ value: id, label: title })) }
  },
  items: ({ tenantId }, ids) => decisionRows(tenantId, { id: { in: ids } }),
})

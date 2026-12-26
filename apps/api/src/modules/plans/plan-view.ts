import type { PlanListRow } from '@876/projects/contracts'
import { planViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import type {
  PrismaWhere,
  ViewFieldBuilder,
} from '../../platform/views/compile.js'
import {
  dateColumn,
  derivedCondition,
  derivedCounts,
  searchColumns,
} from '../../platform/views/list-condition.js'
import {
  PROJECT_SCOPE,
  projectMatch,
  type ProjectScopeQuery,
} from '../list-views/project-scope.js'
import { resourceListHandlers } from '../list-views/resource-list.js'
import { effectivePlanStatus } from './plan-status.js'
import { PLAN_LIST_KINDS, serializePlanSummary } from './serializers.js'

/** An older plan without a status is a draft. */
const STATUSES: Record<string, PrismaWhere> = {
  active: { status: 'active' },
  draft: { OR: [{ status: 'draft' }, { status: null }] },
  completed: { status: 'completed' },
  superseded: { status: 'superseded' },
}
/** The plan of an Issue is stored as `issue-plan`. */
const KINDS: Record<string, PrismaWhere> = {
  exploration: { kind: 'exploration' },
  project: { kind: 'project' },
  'goal-plan': { kind: 'goal-plan' },
  implementation: { kind: 'issue-plan' },
}

const countPlans = (where: PrismaWhere) => prisma.plan.count({ where })

/** Plans linked to one of these goals, or to none of them. */
const goalCondition: ViewFieldBuilder = ({ operator, value }) => {
  const match = {
    targetType: 'goal',
    ...(Array.isArray(value) ? { targetId: { in: value as string[] } } : {}),
  }
  return operator === 'has-any' || operator === 'is-not-empty'
    ? { links: { some: match } }
    : { links: { none: match } }
}

/** The plans of one Project; the request must name it. */
export const planList = resourceListHandlers<ProjectScopeQuery, PlanListRow>({
  resource: planViews,
  scope: PROJECT_SCOPE,
  model: () => prisma.plan,
  async where(request, query) {
    const project = await projectMatch(request, query, { required: true })
    if (project.error !== null) return project
    return {
      data: {
        AND: [
          {
            tenantId: request.tenantId,
            ...project.data,
            kind: { in: [...PLAN_LIST_KINDS] },
          },
          searchColumns(query.q, 'title', 'summary'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    title: { path: 'title', type: 'text' },
    status: derivedCondition(STATUSES),
    kind: derivedCondition(KINDS),
    goal: goalCondition,
    updatedAt: dateColumn('updatedAt'),
    createdAt: dateColumn('createdAt'),
  }),
  sortMap: { updatedAt: 'updatedAt', createdAt: 'createdAt', title: 'title' },
  groups: {
    status: derivedCounts(STATUSES, countPlans),
    kind: derivedCounts(KINDS, countPlans),
  },
  async items({ tenantId }, ids) {
    const [plans, revisions, latest] = await Promise.all([
      prisma.plan.findMany({
        where: { tenantId, id: { in: ids } },
        include: { links: { orderBy: { createdAt: 'asc' } } },
      }),
      prisma.planRevision.groupBy({
        by: ['planId'],
        where: { planId: { in: ids } },
        _count: { _all: true },
      }),
      prisma.planRevision.findMany({
        where: { planId: { in: ids } },
        orderBy: { number: 'desc' },
        distinct: ['planId'],
        select: { planId: true, contentFormat: true },
      }),
    ])
    const linked = (type: string) => [
      ...new Set(
        plans.flatMap((plan) =>
          plan.links.flatMap((link) =>
            link.targetType === type ? [link.targetId] : []
          )
        )
      ),
    ]
    const [goals, issues] = await Promise.all([
      prisma.goal.findMany({
        where: { tenantId, id: { in: linked('goal') }, deletedAt: null },
        select: { id: true, name: true },
      }),
      prisma.issue.findMany({
        where: { tenantId, id: { in: linked('issue') }, deletedAt: null },
        select: { id: true, identifier: true, title: true },
      }),
    ])
    const count = new Map(revisions.map((row) => [row.planId, row._count._all]))
    const format = new Map(latest.map((row) => [row.planId, row.contentFormat]))
    const goalById = new Map(goals.map((goal) => [goal.id, goal]))
    const issueById = new Map(issues.map((issue) => [issue.id, issue]))
    return plans.map(({ links, ...plan }) => ({
      ...serializePlanSummary({
        plan: { ...plan, status: effectivePlanStatus(plan.status) },
        format: format.get(plan.id) === 'richdoc' ? 'richdoc' : 'markdown',
        revisionCount: count.get(plan.id) ?? 0,
      }),
      primary: links.some(
        (link) =>
          link.relation === 'primary_plan' && link.targetId === plan.projectId
      ),
      goals: links.flatMap((link) =>
        link.targetType === 'goal' ? (goalById.get(link.targetId) ?? []) : []
      ),
      issue:
        links
          .filter((link) => link.targetType === 'issue')
          .map((link) => issueById.get(link.targetId))
          .find((issue) => issue !== undefined) ?? null,
      createdAt: fromDbUnixSeconds(plan.createdAt),
    }))
  },
})

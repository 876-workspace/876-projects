import type { VerificationListRow } from '@876/projects/contracts'
import { verificationViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import type { PrismaWhere } from '../../platform/views/compile.js'
import {
  dateColumn,
  derivedCondition,
  derivedCounts,
  searchColumns,
} from '../../platform/views/list-condition.js'
import { tableUnion } from '../../platform/views/table-union.js'
import {
  PROJECT_SCOPE,
  projectMatch,
  type ProjectScopeQuery,
} from '../list-views/project-scope.js'
import { resourceListHandlers } from '../list-views/resource-list.js'

/** Acceptance criteria and checks, which people read as one list. */
const { model, only, perKind } = tableUnion({
  criterion: {
    table: () => prisma.issueAcceptanceCriterion,
    columns: { title: 'description' },
  },
  check: { table: () => prisma.verification, columns: { title: 'name' } },
})

const STATUSES = Object.fromEntries(
  ['pending', 'passed', 'failed', 'waived', 'skipped'].map((status) => [
    status,
    { status },
  ])
)
const KINDS = {
  criterion: only('criterion'),
  check: only('check'),
}

const count = (where: PrismaWhere) => model.count({ where })

const LINKED_ISSUE = { select: { id: true, identifier: true, title: true } }
const LINKED_RUN = { id: true, number: true, title: true }

/** What proves the work of one Project; the request must name it. */
export const verificationList = resourceListHandlers<
  ProjectScopeQuery,
  VerificationListRow
>({
  resource: verificationViews,
  scope: PROJECT_SCOPE,
  model: () => model,
  async where(request, query) {
    const project = await projectMatch(request, query, { required: true })
    if (project.error !== null) return project
    const { tenantId } = request
    return {
      data: {
        AND: [
          { tenantId },
          // Canceled work has nothing left to prove.
          perKind({
            criterion: {
              issue: {
                is: {
                  ...project.data,
                  deletedAt: null,
                  workflowState: { is: { category: { not: 'canceled' } } },
                },
              },
            },
            check: {
              run: {
                is: {
                  ...project.data,
                  status: { not: 'canceled' },
                  issue: { is: { deletedAt: null } },
                },
              },
            },
          }),
          searchColumns(query.q, 'title'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    title: { path: 'title', type: 'text' },
    status: derivedCondition(STATUSES),
    kind: derivedCondition(KINDS),
    updatedAt: dateColumn('updatedAt'),
  }),
  sortMap: { updatedAt: 'updatedAt' },
  groups: {
    status: derivedCounts(STATUSES, count),
    kind: derivedCounts(KINDS, count),
  },
  async items({ tenantId }, ids) {
    const [fromIssues, fromRuns] = await Promise.all([
      prisma.issueAcceptanceCriterion.findMany({
        where: { tenantId, id: { in: ids } },
        include: {
          issue: {
            select: {
              ...LINKED_ISSUE.select,
              runs: {
                where: { status: { not: 'canceled' } },
                orderBy: { number: 'desc' },
                take: 1,
                select: LINKED_RUN,
              },
            },
          },
        },
      }),
      prisma.verification.findMany({
        where: { tenantId, id: { in: ids } },
        include: { run: { select: { ...LINKED_RUN, issue: LINKED_ISSUE } } },
      }),
    ])
    return [
      ...fromIssues.map(({ issue: { runs, ...issue }, ...row }) => ({
        id: row.id,
        kind: 'criterion' as const,
        title: row.description,
        status: row.status as VerificationListRow['status'],
        issue,
        run: runs[0] ?? null,
        externalUrl: null,
        updatedAt: fromDbUnixSeconds(row.updatedAt),
      })),
      ...fromRuns.map(({ run, ...row }) => ({
        id: row.id,
        kind: 'check' as const,
        title: row.name,
        status: row.status as VerificationListRow['status'],
        issue: run?.issue ?? null,
        run: run ? { id: run.id, number: run.number, title: run.title } : null,
        externalUrl: row.externalUrl,
        updatedAt: fromDbUnixSeconds(row.updatedAt),
      })),
    ]
  },
})

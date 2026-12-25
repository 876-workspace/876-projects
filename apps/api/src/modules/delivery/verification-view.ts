import type { VerificationListRow } from '@876/projects/contracts'
import { verificationViews } from '@876/projects/views'

import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { fromDbUnixSeconds } from '../../platform/timestamps.js'
import type { PrismaWhere } from '../../platform/views/compile.js'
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

/*
 * Acceptance criteria and checks are two tables that people read as one list.
 * A condition that differs between them holds one version for each, `title` is
 * the column each names its own way, and every read asks both tables.
 */

type Kind = 'criterion' | 'check'

const PER_KIND = Symbol('per kind')
type PerKind = { [PER_KIND]: Record<Kind, PrismaWhere> }

const perKind = (conditions: Record<Kind, PrismaWhere>): PrismaWhere =>
  ({ [PER_KIND]: conditions }) as unknown as PrismaWhere

const NOTHING: PrismaWhere = { id: { in: [] } }
const TITLE: Record<Kind, string> = { criterion: 'description', check: 'name' }

/** The part of a condition that is about one of the two tables. */
function whereOf(kind: Kind, value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => whereOf(kind, item))
  if (typeof value !== 'object' || value === null) return value
  if (PER_KIND in value)
    return whereOf(kind, (value as PerKind)[PER_KIND][kind])
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key === 'title' ? TITLE[kind] : key,
      whereOf(kind, item),
    ])
  )
}

const criteria = (where: PrismaWhere | undefined) =>
  whereOf('criterion', where ?? {}) as Prisma.IssueAcceptanceCriterionWhereInput
const checks = (where: PrismaWhere | undefined) =>
  whereOf('check', where ?? {}) as Prisma.VerificationWhereInput

type FindArgs = {
  where?: PrismaWhere
  orderBy?: Array<{ updatedAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>
  take?: number
}

/** The two tables behind one name, as `resourceListHandlers` reads a model. */
const criteriaAndChecks = {
  async findMany({ where, orderBy = [], take }: FindArgs) {
    const args = { orderBy, take, select: { id: true, updatedAt: true } }
    const [fromIssues, fromRuns] = await Promise.all([
      prisma.issueAcceptanceCriterion.findMany({
        ...args,
        where: criteria(where),
      }),
      prisma.verification.findMany({ ...args, where: checks(where) }),
    ])
    // Each table keeps its own order, so a tie never moves between two pages.
    const newestFirst = orderBy.some((clause) => clause.updatedAt === 'desc')
    const rows = [...fromIssues, ...fromRuns].sort((a, b) =>
      newestFirst
        ? Number(b.updatedAt - a.updatedAt)
        : Number(a.updatedAt - b.updatedAt)
    )
    return take === undefined ? rows : rows.slice(0, take)
  },
  async count({ where }: { where?: PrismaWhere }) {
    const counts = await Promise.all([
      prisma.issueAcceptanceCriterion.count({ where: criteria(where) }),
      prisma.verification.count({ where: checks(where) }),
    ])
    return counts[0] + counts[1]
  },
  groupBy: () => {
    throw new Error('Each group of the verification list counts itself.')
  },
}

const STATUSES = Object.fromEntries(
  ['pending', 'passed', 'failed', 'waived', 'skipped'].map((status) => [
    status,
    { status },
  ])
)
const KINDS = {
  criterion: perKind({ criterion: {}, check: NOTHING }),
  check: perKind({ criterion: NOTHING, check: {} }),
}

const count = (where: PrismaWhere) => criteriaAndChecks.count({ where })

const LINKED_ISSUE = { select: { id: true, identifier: true, title: true } }
const LINKED_RUN = { id: true, number: true, title: true }

/** What proves the work of one Project; the request must name it. */
export const verificationList = resourceListHandlers<
  ProjectScopeQuery,
  VerificationListRow
>({
  resource: verificationViews,
  scope: PROJECT_SCOPE,
  model: () => criteriaAndChecks,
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

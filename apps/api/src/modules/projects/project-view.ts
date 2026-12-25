import type { ProjectListRow } from '@876/projects/contracts'
import type { ProjectProgress } from '@876/projects/project-progress'
import { projectViews, type ViewGroup } from '@876/projects/views'

import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import type {
  PrismaWhere,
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
import { openBlockedProjectIssuesWhere } from '../issues/issue-filter-query.js'
import { resourceListHandlers } from '../list-views/resource-list.js'
import { getRequestProjectAccessScope } from '../software/project-access.js'
import { projectListRows } from './project-list-rows.js'
import { getProjectProgressMany } from './project-progress.service.js'

const DONE_STATUSES = ['completed', 'canceled']

/** A yes/no field answered by the IDs of the Projects it is true for. */
function fromIds(ids: readonly string[]): ViewFieldBuilder {
  return ({ value }) => ({
    id: value === false ? { notIn: [...ids] } : { in: [...ids] },
  })
}

/** Which run, verification or docs roll-up a field asks about. */
const PROGRESS_FIELDS: Record<string, (progress: ProjectProgress) => number> = {
  activeRun: (progress) => progress.runs.active,
  failedRun: (progress) => progress.runs.failed,
  verificationPending: (progress) =>
    progress.verification.pending + progress.verification.failed,
  docsPending: (progress) => progress.documentation.pending,
}

/** A team filter only matches open Teams, so a private Team reveals nothing. */
const teamCondition =
  (tenantId: string): ViewFieldBuilder =>
  ({ operator, value }) => {
    const open = { tenantId, team: { is: { accessMode: 'open' } } }
    const teamId = Array.isArray(value)
      ? { teamId: { in: value as string[] } }
      : {}
    const match = { ...open, ...teamId }
    return operator === 'has-none' ||
      operator === 'is-none-of' ||
      operator === 'is-empty'
      ? { teams: { none: match } }
      : { teams: { some: match } }
  }

/** A member is the lead or anyone on the Project. */
const memberCondition: ViewFieldBuilder = ({ operator, value }) => {
  const ids = Array.isArray(value) ? (value as string[]) : undefined
  const userId = ids ? { in: ids } : { not: null }
  const match = {
    OR: [{ leadUserId: userId }, { members: { some: { userId } } }],
  }
  const excluded =
    operator === 'has-none' ||
    operator === 'is-none-of' ||
    operator === 'is-empty'
  if (!excluded) return match
  return {
    AND: [
      ids
        ? { OR: [{ leadUserId: null }, { leadUserId: { notIn: ids } }] }
        : { leadUserId: null },
      { members: { none: { userId } } },
    ],
  }
}

/**
 * The fields a Project view filters by. Roll-ups that a query cannot express
 * are read first, and only when the filter asks about them.
 */
async function projectFieldMap(
  tenantId: string,
  filter: ViewGroup | undefined,
  now = nowUnixSeconds()
): Promise<ViewFieldMap> {
  const conditions = filterConditions(filter)
  const asks = (field: string) =>
    conditions.some((condition) => condition.field === field)

  const rollups: Record<string, ViewFieldBuilder> = {}
  const progressFields = Object.keys(PROGRESS_FIELDS).filter(asks)
  if (progressFields.length > 0) {
    const projects = await prisma.project.findMany({
      where: { tenantId },
      select: { id: true },
    })
    const progress = [
      ...(await getProjectProgressMany(
        tenantId,
        projects.map((project) => project.id)
      )),
    ]
    for (const field of progressFields)
      rollups[field] = fromIds(
        progress
          .filter(([, value]) => PROGRESS_FIELDS[field]!(value) > 0)
          .map(([id]) => id)
      )
  }

  // Each "within N days" condition has its own cut-off.
  const updatedSince = new Map<number, string[]>()
  for (const condition of conditions) {
    if (condition.field !== 'updatedWithinDays') continue
    const days = condition.value
    if (typeof days !== 'number' || updatedSince.has(days)) continue
    const rows = await prisma.statusUpdate.findMany({
      where: {
        tenantId,
        subjectType: 'project',
        deletedAt: null,
        publishedAt: { gte: toDbUnixSeconds(now - days * 86_400) },
      },
      select: { subjectId: true },
      distinct: ['subjectId'],
    })
    updatedSince.set(
      days,
      rows.map((row) => row.subjectId)
    )
  }

  // The same "blocked" rule as one Project's, for every Project at once.
  const blockedIssue = openBlockedProjectIssuesWhere(tenantId, '') as Record<
    string,
    unknown
  >
  delete blockedIssue.projectId
  const late: Prisma.ProjectWhereInput = {
    targetDate: { not: null, lt: toDbUnixSeconds(now) },
    status: { notIn: DONE_STATUSES },
  }
  const onTime: Prisma.ProjectWhereInput = {
    OR: [
      { targetDate: null },
      { targetDate: { gte: toDbUnixSeconds(now) } },
      { status: { in: DONE_STATUSES } },
    ],
  }

  return {
    name: { path: 'name', type: 'text' },
    status: { path: 'status' },
    health: { path: 'health' },
    lead: listCondition(ownColumn, 'leadUserId', true),
    team: teamCondition(tenantId),
    member: memberCondition,
    customer: listCondition(ownColumn, 'customerId', true),
    targetDate: dateColumn('targetDate', true),
    createdAt: dateColumn('createdAt'),
    updatedWithinDays: ({ value }) => ({
      id: { in: updatedSince.get(value as number) ?? [] },
    }),
    overdue: ({ value }) => (value === false ? onTime : late) as PrismaWhere,
    blocked: ({ value }) => ({
      issues: value === false ? { none: blockedIssue } : { some: blockedIssue },
    }),
    archived: archivedCondition,
    ...rollups,
  }
}

/** Projects of the organization that the caller may open. */
export const projectList = resourceListHandlers<object, ProjectListRow>({
  resource: projectViews,
  archives: true,
  model: () => prisma.project,
  async where({ tenantId, res }, { q }) {
    const access = getRequestProjectAccessScope(res)
    return {
      data: {
        AND: [
          { tenantId },
          access && !access.unrestricted
            ? { id: { in: [...access.readableIds] } }
            : {},
          searchColumns(q, 'name', 'key', 'description'),
        ],
      },
      error: null,
    }
  },
  fieldMap: ({ tenantId }, filter) => projectFieldMap(tenantId, filter),
  sortMap: {
    // The manual order, newest first among Projects that share a position.
    position: (direction) => [{ position: direction }, { createdAt: 'desc' }],
    name: 'name',
    targetDate: 'targetDate',
    createdAt: 'createdAt',
  },
  groups: { status: 'status', health: 'health', lead: 'leadUserId' },
  async options({ tenantId }) {
    // Only open Teams, as the team filter matches no other.
    const teams = await prisma.team.findMany({
      where: { tenantId, accessMode: 'open', retiredAt: null },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    })
    return { team: teams.map(({ id, name }) => ({ value: id, label: name })) }
  },
  items: ({ tenantId }, ids) => projectListRows(tenantId, ids),
})

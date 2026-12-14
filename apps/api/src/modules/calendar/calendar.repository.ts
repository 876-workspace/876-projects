import { prisma } from '../../db/index.js'
import type { ProjectEventLinkRow } from './calendar.serializers.js'
import type { SessionRow } from '../agent-sessions/agent-session.mapper.js'

export type CreateEventLinkParams = {
  eventId: string
  tenantId: string
  projectId: string
  goalId: string | null
  issueId: string | null
  kind: string
  createdAt: bigint
  updatedAt: bigint
}

export type UpdateEventLinkParams = {
  goalId?: string | null
  issueId?: string | null
  kind?: string
  updatedAt: bigint
}

export type CalendarProjectRow = {
  id: string
  name: string
  startDate: bigint | number | null
  targetDate: bigint | number | null
}

export type CalendarGoalRow = {
  id: string
  projectId: string
  name: string
  startDate: bigint | number | null
  targetDate: bigint | number | null
}

export type CalendarIssueRow = {
  id: string
  projectId: string
  identifier: string
  title: string
  status: string
  dueDate: bigint | number | null
  plannedStartDate: bigint | number | null
  plannedFinishDate: bigint | number | null
}

export async function createEventLink(
  params: CreateEventLinkParams
): Promise<ProjectEventLinkRow> {
  const row = await prisma['projectEventLink'].create({ data: params })
  return row as unknown as ProjectEventLinkRow
}

export async function listEventLinks(
  tenantId: string,
  projectId?: string
): Promise<ProjectEventLinkRow[]> {
  const rows = await prisma['projectEventLink'].findMany({
    where: { tenantId, ...(projectId ? { projectId } : {}) },
    orderBy: [{ eventId: 'asc' }],
  })
  return rows as unknown as ProjectEventLinkRow[]
}

export async function retrieveEventLink(
  tenantId: string,
  eventId: string
): Promise<ProjectEventLinkRow | null> {
  const row = await prisma['projectEventLink'].findFirst({
    where: { tenantId, eventId },
  })
  return row as unknown as ProjectEventLinkRow | null
}

export async function updateEventLink(
  tenantId: string,
  eventId: string,
  patch: UpdateEventLinkParams
): Promise<ProjectEventLinkRow> {
  const row = await prisma['projectEventLink'].update({
    where: { eventId },
    data: patch,
  })
  if (row.tenantId !== tenantId)
    throw new Error('Project event link tenant scope changed unexpectedly.')
  return row as unknown as ProjectEventLinkRow
}

export async function deleteEventLink(
  tenantId: string,
  eventId: string
): Promise<void> {
  await prisma['projectEventLink'].deleteMany({ where: { tenantId, eventId } })
}

export async function listCalendarProjects(
  tenantId: string,
  projectId?: string
): Promise<CalendarProjectRow[]> {
  const rows = await prisma.project.findMany({
    where: { tenantId, ...(projectId ? { id: projectId } : {}) },
    select: { id: true, name: true, startDate: true, targetDate: true },
    orderBy: { id: 'asc' },
  })
  return rows as unknown as CalendarProjectRow[]
}

export async function listCalendarGoals(
  tenantId: string,
  projectId?: string
): Promise<CalendarGoalRow[]> {
  const rows = await prisma.goal.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...(projectId ? { projectId } : {}),
    },
    select: {
      id: true,
      projectId: true,
      name: true,
      startDate: true,
      targetDate: true,
    },
    orderBy: { id: 'asc' },
  })
  return rows as unknown as CalendarGoalRow[]
}

export async function listCalendarIssues(
  tenantId: string,
  projectId?: string
): Promise<CalendarIssueRow[]> {
  const rows = await prisma.issue.findMany({
    where: {
      tenantId,
      deletedAt: null,
      ...(projectId ? { projectId } : {}),
    },
    select: {
      id: true,
      projectId: true,
      identifier: true,
      title: true,
      status: true,
      dueDate: true,
      plannedStartDate: true,
      plannedFinishDate: true,
    },
    orderBy: { id: 'asc' },
  })
  return rows as unknown as CalendarIssueRow[]
}

export const MY_WORK_SECTION_LIMIT = 50

/** Which projects the caller may read; `null` means every project. */
export type MyWorkAccess = {
  readableProjectIds: readonly string[] | null
  allowUnassignedWorkspace: boolean
  readableTeamIds?: readonly string[]
  memberTeamIds?: readonly string[]
}

export type MyWorkIssueRow = CalendarIssueRow & {
  workflowStateId: string
  priority: string
  updatedAt: bigint | number
  projectKey: string | null
}

export type MyWorkAgentIssueRow = MyWorkIssueRow & {
  execution: { id: string; status: string; startedAt: bigint | number | null }
}

export type MyWorkSectionRows<T> = { rows: T[]; totalCount: number }

const PRIORITY_RANK: Record<string, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
  none: 4,
}

function priorityRank(priority: string): number {
  return PRIORITY_RANK[priority] ?? PRIORITY_RANK['none'] ?? 4
}

/** Open, live, readable Issues in the tenant that also match every `extra` clause. */
function myWorkWhere(
  tenantId: string,
  openStateIds: readonly string[],
  access: MyWorkAccess,
  ...extra: Record<string, unknown>[]
) {
  const readable = access.readableProjectIds
    ? [
        {
          OR: [
            { projectId: { in: [...access.readableProjectIds] } },
            ...(access.allowUnassignedWorkspace ? [{ projectId: null }] : []),
          ],
        },
      ]
    : []
  return {
    tenantId,
    deletedAt: null,
    archivedAt: null,
    workflowStateId: { in: [...openStateIds] },
    AND: [
      ...readable,
      ...(access.readableTeamIds === undefined ? [] : [{
        OR: [{ teamId: null }, { teamId: { in: [...access.readableTeamIds] } }],
      }]),
      ...extra,
    ],
  }
}

const MY_WORK_ISSUE_SELECT = {
  id: true,
  projectId: true,
  identifier: true,
  title: true,
  status: true,
  workflowStateId: true,
  priority: true,
  dueDate: true,
  plannedStartDate: true,
  plannedFinishDate: true,
  updatedAt: true,
  project: { select: { key: true } },
} as const

/**
 * Priority is a string column, so it cannot be ordered in the database.
 * Rank the small id/priority projection of every match, keep the top
 * `MY_WORK_SECTION_LIMIT`, and load full rows for only those.
 */
async function topMyWorkIssues(
  where: ReturnType<typeof myWorkWhere>
): Promise<MyWorkSectionRows<MyWorkIssueRow>> {
  const matches = await prisma.issue.findMany({
    where,
    select: { id: true, priority: true, updatedAt: true },
  })
  const ranked = matches
    .sort(
      (a, b) =>
        priorityRank(a.priority) - priorityRank(b.priority) ||
        Number(b.updatedAt) - Number(a.updatedAt) ||
        (a.id < b.id ? -1 : 1)
    )
    .slice(0, MY_WORK_SECTION_LIMIT)
  if (ranked.length === 0) return { rows: [], totalCount: matches.length }
  const rows = await prisma.issue.findMany({
    where: { ...where, id: { in: ranked.map((match) => match.id) } },
    select: MY_WORK_ISSUE_SELECT,
  })
  const byId = new Map(rows.map((row) => [row.id, row]))
  return {
    rows: ranked.flatMap((match) => {
      const row = byId.get(match.id)
      if (!row) return []
      const { project, ...issue } = row
      return [{ ...issue, projectKey: project?.key ?? null }]
    }) as unknown as MyWorkIssueRow[],
    totalCount: matches.length,
  }
}

/** Open Issues assigned to the user. */
export function listAssignedMyWorkIssues(
  tenantId: string,
  userId: string,
  openStateIds: readonly string[],
  access: MyWorkAccess
): Promise<MyWorkSectionRows<MyWorkIssueRow>> {
  return topMyWorkIssues(
    myWorkWhere(tenantId, openStateIds, access, { assigneeUserId: userId })
  )
}

/** Open Issues owned by joined Teams, excluding Issues already assigned to the viewer. */
export function listTeamMyWorkIssues(
  tenantId: string,
  userId: string,
  openStateIds: readonly string[],
  access: MyWorkAccess
) {
  return topMyWorkIssues(myWorkWhere(tenantId, openStateIds, access, {
    teamId: { in: [...(access.memberTeamIds ?? [])] },
    OR: [{ assigneeUserId: null }, { assigneeUserId: { not: userId } }],
  }))
}

export async function listMyWorkGoals(tenantId: string, userId: string, access: MyWorkAccess) {
  const where = {
    tenantId,
    deletedAt: null,
    status: 'open',
    ...(access.readableProjectIds === null ? {} : { projectId: { in: [...access.readableProjectIds] } }),
    project: { archivedAt: null },
    OR: [
      { ownerUserId: userId },
      { teamId: { in: [...(access.memberTeamIds ?? [])] } },
    ],
  }
  const [totalCount, rows] = await Promise.all([
    prisma.goal.count({ where }),
    prisma.goal.findMany({
      where,
      select: { id: true, projectId: true, teamId: true, ownerUserId: true, name: true, targetDate: true },
      orderBy: [{ targetDate: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
      take: MY_WORK_SECTION_LIMIT,
    }),
  ])
  return { totalCount, rows }
}

/**
 * Open Issues created by the user, or by an Execution on a Run the user
 * created. One query joins Executions to Runs; nothing runs per Issue.
 */
export async function listCreatedMyWorkIssues(
  tenantId: string,
  userId: string,
  openStateIds: readonly string[],
  access: MyWorkAccess
): Promise<MyWorkSectionRows<MyWorkIssueRow>> {
  const executions = await prisma.execution.findMany({
    where: { tenantId, run: { createdByUserId: userId } },
    select: { id: true },
  })
  const creator = [
    { creatorUserId: userId },
    ...(executions.length > 0
      ? [
          {
            creatorActorType: 'agent',
            creatorActorId: { in: executions.map((execution) => execution.id) },
          },
        ]
      : []),
  ]
  return topMyWorkIssues(
    myWorkWhere(tenantId, openStateIds, access, { OR: creator })
  )
}

/**
 * Open Issues with a live Execution on a Run the user created.
 * The Issue is the Execution's assigned Issue, or the Run's Issue when the
 * Execution has none.
 */
export async function listAgentWorkMyWorkIssues(
  tenantId: string,
  openStateIds: readonly string[],
  access: MyWorkAccess,
  executions: readonly SessionRow[]
): Promise<MyWorkSectionRows<MyWorkAgentIssueRow>> {
  // One current Execution per Issue: the latest live execution.
  const executionByIssue = new Map<
    string,
    { id: string; status: string; startedAt: bigint | number | null }
  >()
  for (const execution of executions) {
    const issueId = execution.assignedIssueId ?? execution.run.issueId
    const current = executionByIssue.get(issueId)
    const better =
      !current ||
      Number(execution.startedAt ?? 0) > Number(current.startedAt ?? 0)
    if (better)
      executionByIssue.set(issueId, {
        id: execution.id,
        status: execution.status,
        startedAt: execution.startedAt,
      })
  }
  if (executionByIssue.size === 0) return { rows: [], totalCount: 0 }
  const section = await topMyWorkIssues(
    myWorkWhere(tenantId, openStateIds, access, {
      id: { in: [...executionByIssue.keys()] },
    })
  )
  return {
    totalCount: section.totalCount,
    rows: section.rows.flatMap((row) => {
      const execution = executionByIssue.get(row.id)
      return execution ? [{ ...row, execution }] : []
    }),
  }
}

export async function retrieveIssueDueDate(
  tenantId: string,
  issueId: string
): Promise<{ dueDate: bigint | number | null } | null> {
  const row = await prisma.issue.findFirst({
    where: { tenantId, id: issueId, deletedAt: null },
    select: { dueDate: true },
  })
  return row as unknown as { dueDate: bigint | number | null } | null
}

export async function retrieveGoalTargetDate(
  tenantId: string,
  goalId: string
): Promise<{ targetDate: bigint | number | null } | null> {
  const row = await prisma.goal.findFirst({
    where: { tenantId, id: goalId, deletedAt: null },
    select: { targetDate: true },
  })
  return row as unknown as { targetDate: bigint | number | null } | null
}

export async function retrieveEventStart(
  tenantId: string,
  eventId: string
): Promise<{ eventId: string } | null> {
  const row = await prisma['projectEventLink'].findFirst({
    where: { tenantId, eventId },
    select: { eventId: true },
  })
  return row
}

import { prisma } from '../../db/index.js'
import type { ProjectEventLinkRow } from './calendar.serializers.js'
import type { SessionRow } from '../agent-sessions/agent-session.mapper.js'
import { toDbUnixSeconds } from '../../platform/timestamps.js'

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

/** Clauses limiting Issues to the Projects and Teams the caller may read. */
function readableIssueClauses(access: MyWorkAccess) {
  return [
    ...(access.readableProjectIds
      ? [
          {
            OR: [
              { projectId: { in: [...access.readableProjectIds] } },
              ...(access.allowUnassignedWorkspace ? [{ projectId: null }] : []),
            ],
          },
        ]
      : []),
    ...(access.readableTeamIds === undefined
      ? []
      : [
          {
            OR: [
              { teamId: null },
              { teamId: { in: [...access.readableTeamIds] } },
            ],
          },
        ]),
  ]
}

/** Open, live, readable Issues in the tenant that also match every `extra` clause. */
function myWorkWhere(
  tenantId: string,
  openStateIds: readonly string[],
  access: MyWorkAccess,
  ...extra: Record<string, unknown>[]
) {
  return {
    tenantId,
    deletedAt: null,
    archivedAt: null,
    workflowStateId: { in: [...openStateIds] },
    AND: [...readableIssueClauses(access), ...extra],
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

/** Issues assigned to the user that are in a `started` workflow state. */
export function listInProgressMyWorkIssues(
  tenantId: string,
  userId: string,
  startedStateIds: readonly string[],
  access: MyWorkAccess
): Promise<MyWorkSectionRows<MyWorkIssueRow>> {
  return topMyWorkIssues(
    myWorkWhere(tenantId, startedStateIds, access, { assigneeUserId: userId })
  )
}

/** Open Issues owned by joined Teams, excluding Issues already assigned to the viewer. */
export function listTeamMyWorkIssues(
  tenantId: string,
  userId: string,
  openStateIds: readonly string[],
  access: MyWorkAccess
) {
  return topMyWorkIssues(
    myWorkWhere(tenantId, openStateIds, access, {
      teamId: { in: [...(access.memberTeamIds ?? [])] },
      OR: [{ assigneeUserId: null }, { assigneeUserId: { not: userId } }],
    })
  )
}

export async function listMyWorkGoals(
  tenantId: string,
  userId: string,
  access: MyWorkAccess
) {
  const where = {
    tenantId,
    deletedAt: null,
    status: 'open',
    ...(access.readableProjectIds === null
      ? {}
      : { projectId: { in: [...access.readableProjectIds] } }),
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
      select: {
        id: true,
        projectId: true,
        teamId: true,
        ownerUserId: true,
        name: true,
        targetDate: true,
      },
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

/** Open Issues assigned to the user whose due date is before `dueBefore` (unix seconds). */
export function listDueMyWorkIssues(
  tenantId: string,
  userId: string,
  openStateIds: readonly string[],
  access: MyWorkAccess,
  dueBefore: number
): Promise<MyWorkSectionRows<MyWorkIssueRow>> {
  return topMyWorkIssues(
    myWorkWhere(tenantId, openStateIds, access, {
      assigneeUserId: userId,
      dueDate: { not: null, lt: toDbUnixSeconds(dueBefore) },
    })
  )
}

export type MyWorkClosedIssueRow = Omit<MyWorkIssueRow, 'workflowStateId'> & {
  workflowState: { name: string; category: string }
  completedAt: bigint | number | null
}

const MY_WORK_CLOSED_SELECT = {
  ...MY_WORK_ISSUE_SELECT,
  completedAt: true,
  workflowState: { select: { name: true, category: true } },
} as const

function closedRow(row: {
  project: { key: string } | null
}): MyWorkClosedIssueRow {
  const { project, ...issue } = row
  return {
    ...issue,
    projectKey: project?.key ?? null,
  } as unknown as MyWorkClosedIssueRow
}

export type MyWorkDelegatedRunRow = {
  runId: string
  runStatus: string
  runCompletedAt: bigint | number | null
  issue: MyWorkClosedIssueRow
  latestExecution: {
    id: string
    status: string
    startedAt: bigint | number | null
  } | null
  hasOpenDecision: boolean
}

/** Runs finished longer ago than this leave the Delegated section. */
const DELEGATED_FINISHED_WINDOW_SECONDS = 7 * 24 * 60 * 60

/**
 * Runs the user created that are still going, or ended in the last seven days,
 * newest first, each with its newest Execution and whether an open Decision
 * waits on it. One query; nothing runs per Run.
 */
export async function listDelegatedMyWorkRuns(
  tenantId: string,
  userId: string,
  access: MyWorkAccess,
  now: number
): Promise<MyWorkDelegatedRunRow[]> {
  const since = toDbUnixSeconds(now - DELEGATED_FINISHED_WINDOW_SECONDS)
  const rows = await prisma.run.findMany({
    where: {
      tenantId,
      createdByUserId: userId,
      OR: [
        { status: { notIn: ['completed', 'canceled', 'failed'] } },
        { updatedAt: { gte: since } },
      ],
      issue: {
        deletedAt: null,
        archivedAt: null,
        AND: readableIssueClauses(access),
      },
    },
    select: {
      id: true,
      status: true,
      completedAt: true,
      issue: { select: MY_WORK_CLOSED_SELECT },
      executions: {
        orderBy: [
          { startedAt: { sort: 'desc', nulls: 'last' } },
          { createdAt: 'desc' },
        ],
        take: 1,
        select: { id: true, status: true, startedAt: true },
      },
      decisions: {
        where: {
          status: 'proposed',
          OR: [
            { kind: 'open-question' },
            { title: { startsWith: 'OPEN:' } },
            { bodyMarkdown: { startsWith: 'OPEN:' } },
          ],
        },
        select: { id: true },
        take: 1,
      },
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: 200,
  })
  return rows.map((row) => ({
    runId: row.id,
    runStatus: row.status,
    runCompletedAt: row.completedAt,
    issue: closedRow(row.issue),
    latestExecution: row.executions[0] ?? null,
    hasOpenDecision: row.decisions.length > 0,
  }))
}

/** Of these Issues, the ids an agent closed (their latest `closed` event has an agent actor). */
export async function listAgentClosedIssueIds(
  tenantId: string,
  issueIds: readonly string[]
): Promise<Set<string>> {
  if (issueIds.length === 0) return new Set()
  const events = await prisma.issueEvent.findMany({
    where: { tenantId, type: 'closed', issueId: { in: [...issueIds] } },
    select: { issueId: true, actorType: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  })
  const latest = new Map<string, string>()
  for (const event of events)
    if (!latest.has(event.issueId)) latest.set(event.issueId, event.actorType)
  return new Set(
    [...latest].flatMap(([issueId, actorType]) =>
      actorType === 'agent' ? [issueId] : []
    )
  )
}

export type MyWorkCompletedRow = {
  issue: MyWorkClosedIssueRow
  completedBy: 'me' | 'agent'
  completedAt: bigint | number
}

/**
 * Issues closed in `[from, to]` by the user, or by an Execution on a Run the
 * user created, read from the Issue's `closed` events.
 */
export async function listCompletedMyWorkIssues(
  tenantId: string,
  userId: string,
  access: MyWorkAccess,
  from: number,
  to: number
): Promise<MyWorkSectionRows<MyWorkCompletedRow>> {
  const executions = await prisma.execution.findMany({
    where: { tenantId, run: { createdByUserId: userId } },
    select: { id: true },
  })
  const events = await prisma.issueEvent.findMany({
    where: {
      tenantId,
      type: 'closed',
      createdAt: { gte: toDbUnixSeconds(from), lte: toDbUnixSeconds(to) },
      OR: [
        { actorUserId: userId },
        ...(executions.length > 0
          ? [
              {
                actorType: 'agent',
                actorId: { in: executions.map((execution) => execution.id) },
              },
            ]
          : []),
      ],
    },
    select: { issueId: true, actorUserId: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  })
  const closedBy = new Map<
    string,
    { completedBy: 'me' | 'agent'; completedAt: bigint | number }
  >()
  for (const event of events)
    if (!closedBy.has(event.issueId))
      closedBy.set(event.issueId, {
        completedBy: event.actorUserId === userId ? 'me' : 'agent',
        completedAt: event.createdAt,
      })
  if (closedBy.size === 0) return { rows: [], totalCount: 0 }
  const issues = await prisma.issue.findMany({
    where: {
      tenantId,
      deletedAt: null,
      archivedAt: null,
      id: { in: [...closedBy.keys()] },
      workflowState: { category: 'completed' },
      AND: readableIssueClauses(access),
    },
    select: MY_WORK_CLOSED_SELECT,
  })
  const rows = issues
    .flatMap((issue) => {
      const closed = closedBy.get(issue.id)
      return closed ? [{ issue: closedRow(issue), ...closed }] : []
    })
    .sort(
      (a, b) =>
        Number(b.completedAt) - Number(a.completedAt) ||
        (a.issue.id < b.issue.id ? -1 : 1)
    )
  return { rows: rows.slice(0, MY_WORK_SECTION_LIMIT), totalCount: rows.length }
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

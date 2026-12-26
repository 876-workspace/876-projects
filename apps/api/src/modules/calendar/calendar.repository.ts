import { prisma } from '../../db/index.js'
import type { ProjectEventLinkRow } from './calendar.serializers.js'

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

/** An Issue as a My Work section shows it, with its workflow state. */
export type MyWorkIssueRow = Omit<CalendarIssueRow, 'status'> & {
  priority: string
  updatedAt: bigint | number
  projectKey: string | null
  workflowState: { name: string; category: string }
}

export type MyWorkAgentIssueRow = MyWorkIssueRow & {
  execution: { id: string; status: string; startedAt: bigint | number | null }
}

export type MyWorkSectionRows<T> = { rows: T[]; totalCount: number }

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

export type MyWorkDelegatedRunRow = {
  runId: string
  runStatus: string
  runCompletedAt: bigint | number | null
  issue: MyWorkIssueRow
  latestExecution: {
    id: string
    status: string
    startedAt: bigint | number | null
  } | null
  hasOpenDecision: boolean
}

export type MyWorkCompletedRow = {
  issue: MyWorkIssueRow
  completedBy: 'me' | 'agent'
  completedAt: bigint | number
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

import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../../http/error-handler.js'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import * as moduleStates from '../../module-state/module-state.repository.js'
import { withRequestMemo } from '../../../platform/request-memo.js'

const moduleOverrides = vi.mocked(moduleStates.list)

function disableModules(...modules: string[]) {
  moduleOverrides.mockResolvedValueOnce(
    modules.map((module, index) => ({
      id: `omod_test_${index}`,
      tenantId: 'prjten_cal_1',
      module,
      isEnabled: false,
      updatedBy: null,
      createdAt: 1n,
      updatedAt: 1n,
    }))
  )
}

const {
  layoutsRepo,
  projectCustomFieldsRepo,
  tenantsRepo,
  projectsRepo,
  workStructureRepo,
  goalDetailsRepo,
  goalListRepo,
  taskListsRepo,
  cyclesRepo,
  typeAccess,
  issuesRepo,
  issueLinksRepo,
  labelsRepo,
  commentsRepo,
  ganttRepo,
  baselinesRepo,
  calendarRepo,
  myWorkRepo,
  workReminders,
  workEvents,
  workParticipants,
  workCalendars,
  workClient,
  ensurePrimaryCalendarId,
  signedIn,
} = vi.hoisted(() => ({
  layoutsRepo: {
    listLayouts: vi.fn(),
    retrieveLayout: vi.fn(),
    createLayout: vi.fn(),
    updateLayout: vi.fn(),
    softDeleteLayout: vi.fn(),
    clearDefaultInScope: vi.fn(),
  },
  projectCustomFieldsRepo: {
    listProjectCustomFields: vi.fn(),
    retrieveProjectCustomField: vi.fn(),
    retrieveProjectCustomFieldByKey: vi.fn(),
    createProjectCustomField: vi.fn(),
    updateProjectCustomField: vi.fn(),
    archiveProjectCustomField: vi.fn(),
    listProjectCustomFieldValues: vi.fn(),
    listProjectCustomFieldValuesForProjects: vi.fn(),
    upsertProjectCustomFieldValue: vi.fn(),
    clearProjectCustomFieldValue: vi.fn(),
  },
  tenantsRepo: { retrieveByOrganization: vi.fn() },
  projectsRepo: {
    list: vi.fn(),
    count: vi.fn(),
    retrieve: vi.fn(),
    retrieveByKey: vi.fn(),
    retrieveBySlug: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    archive: vi.fn(),
    hardDelete: vi.fn(),
    listMembers: vi.fn(),
    retrieveMember: vi.fn(),
    createMember: vi.fn(),
    removeMember: vi.fn(),
  },
  workStructureRepo: { seedPreset: vi.fn(), listAllWorkflowStates: vi.fn() },
  goalDetailsRepo: {
    goalProgress: vi.fn(),
    listGoalComments: vi.fn(),
    retrieveGoalComment: vi.fn(),
    createGoalComment: vi.fn(),
    updateGoalComment: vi.fn(),
    deleteGoalComment: vi.fn(),
    listGoalEvents: vi.fn(),
    createGoalEvent: vi.fn(),
    listGoalCustomFields: vi.fn(),
    retrieveGoalCustomField: vi.fn(),
    retrieveGoalCustomFieldByKey: vi.fn(),
    createGoalCustomField: vi.fn(),
    updateGoalCustomField: vi.fn(),
    archiveGoalCustomField: vi.fn(),
    listGoalCustomFieldValues: vi.fn(),
    upsertGoalCustomFieldValue: vi.fn(),
    clearGoalCustomFieldValue: vi.fn(),
  },
  goalListRepo: { listOrganizationGoals: vi.fn() },
  taskListsRepo: {
    listTaskLists: vi.fn(),
    retrieveTaskList: vi.fn(),
    createTaskList: vi.fn(),
    updateTaskList: vi.fn(),
    softDeleteTaskList: vi.fn(),
    taskListProgress: vi.fn(),
    countProjectTaskLists: vi.fn(),
    listProjectIssuesForBreakdown: vi.fn(),
    assignIssuesToTaskList: vi.fn(),
  },
  cyclesRepo: {
    listCycles: vi.fn(),
    retrieveCycle: vi.fn(),
    retrieveCycleByNumber: vi.fn(),
    maxCycleNumber: vi.fn(),
    createCycle: vi.fn(),
    updateCycle: vi.fn(),
    softDeleteCycle: vi.fn(),
    cycleProgress: vi.fn(),
    cycleThroughput: vi.fn(),
    assignIssuesToCycle: vi.fn(),
    unassignIssueFromCycle: vi.fn(),
  },
  typeAccess: { resolveOwnedWorkItemType: vi.fn() },
  issuesRepo: {
    buildWhereClause: vi.fn(),
    list: vi.fn(),
    count: vi.fn(),
    retrieve: vi.fn(),
    retrieveByIdentifier: vi.fn(),
    retrieveByRef: vi.fn(),
    listEvents: vi.fn(),
    softDelete: vi.fn(),
    hardDelete: vi.fn(),
    getBatchEnrichment: vi.fn(),
    transaction: vi.fn(),
  },
  issueLinksRepo: {
    listRelations: vi.fn(),
    findRelation: vi.fn(),
    findUnorderedRelation: vi.fn(),
    createRelation: vi.fn(),
    deleteRelation: vi.fn(),
    listPredecessorLinks: vi.fn(),
    listSuccessorLinks: vi.fn(),
    listSuccessorDependencies: vi.fn(),
    findDependency: vi.fn(),
    findDependencyBetween: vi.fn(),
    createDependency: vi.fn(),
    updateDependency: vi.fn(),
    deleteDependency: vi.fn(),
    listSuccessorIds: vi.fn(),
    listRelationsForIssues: vi.fn(),
    listDependenciesForIssues: vi.fn(),
    listIssueStatuses: vi.fn(),
  },
  labelsRepo: {
    list: vi.fn(),
    retrieve: vi.fn(),
    retrieveByName: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    hardDelete: vi.fn(),
  },
  commentsRepo: {
    list: vi.fn(),
    count: vi.fn(),
    retrieve: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDelete: vi.fn(),
    hardDelete: vi.fn(),
  },
  ganttRepo: {
    listGanttGoals: vi.fn(),
    listGanttTaskLists: vi.fn(),
    listGanttIssues: vi.fn(),
    listGanttDependencies: vi.fn(),
  },
  baselinesRepo: {
    listBaselines: vi.fn(),
    retrieveBaseline: vi.fn(),
    countBaselineItems: vi.fn(),
    countBaselineItemsMany: vi.fn(),
    listBaselineItems: vi.fn(),
    createBaseline: vi.fn(),
    createBaselineItems: vi.fn(),
    deleteBaseline: vi.fn(),
  },
  calendarRepo: {
    createEventLink: vi.fn(),
    listEventLinks: vi.fn(),
    retrieveEventLink: vi.fn(),
    updateEventLink: vi.fn(),
    deleteEventLink: vi.fn(),
    createEvent: vi.fn(),
    listEvents: vi.fn(),
    retrieveEvent: vi.fn(),
    updateEvent: vi.fn(),
    deleteEvent: vi.fn(),
    createAttendee: vi.fn(),
    retrieveAttendee: vi.fn(),
    listAttendeesForEvents: vi.fn(),
    listAttendeesByUser: vi.fn(),
    updateAttendee: vi.fn(),
    deleteAttendee: vi.fn(),
    listCalendarProjects: vi.fn(),
    listCalendarGoals: vi.fn(),
    listCalendarIssues: vi.fn(),
    listMyWorkGoals: vi.fn(),
    MY_WORK_SECTION_LIMIT: 50,
    retrieveIssueDueDate: vi.fn(),
    retrieveGoalTargetDate: vi.fn(),
  },
  myWorkRepo: { readMyWorkIssues: vi.fn() },
  workReminders: {
    list: vi.fn(),
    retrieve: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    recurrenceRetrieve: vi.fn(),
    recurrenceSet: vi.fn(),
    recurrenceClear: vi.fn(),
  },
  workEvents: {
    list: vi.fn(),
    retrieve: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    recurrenceRetrieve: vi.fn(),
    recurrenceSet: vi.fn(),
    recurrenceClear: vi.fn(),
  },
  workParticipants: { create: vi.fn(), update: vi.fn(), delete: vi.fn() },
  workCalendars: { ensurePrimary: vi.fn() },
  workClient: vi.fn(),
  ensurePrimaryCalendarId: vi.fn(),
  signedIn: { verifySessionToken: vi.fn(), resolveSessionAccess: vi.fn() },
}))

vi.mock('../../tenants/tenants.repository.js', () => tenantsRepo)
vi.mock('../../projects/projects.repository.js', () => projectsRepo)
vi.mock(
  '../../work-structure/work-structure.repository.js',
  () => workStructureRepo
)
vi.mock(
  '../../work-structure/goal-details.repository.js',
  () => goalDetailsRepo
)
vi.mock('../../work-structure/goal-list.repository.js', () => goalListRepo)
vi.mock('../../work-structure/task-lists.repository.js', () => taskListsRepo)
vi.mock('../../work-structure/cycles.repository.js', () => cyclesRepo)
vi.mock('../../work-structure/work-item-type-access.js', () => typeAccess)
vi.mock('../../issues/issues.repository.js', () => issuesRepo)
vi.mock('../../issues/issue-links.repository.js', () => issueLinksRepo)
vi.mock('../../labels/labels.repository.js', () => labelsRepo)
vi.mock('../../comments/comments.repository.js', () => commentsRepo)
vi.mock('../../projects/gantt.repository.js', () => ganttRepo)
vi.mock('../../projects/baselines.repository.js', () => baselinesRepo)
const offsets = vi.hoisted(() => ({
  readOffsets: vi.fn(),
  saveOffset: vi.fn(),
  forgetOffset: vi.fn(),
  pendingOffsets: vi.fn(),
  finishOffset: vi.fn(),
  targetExists: vi.fn(),
}))
vi.mock('../reminder-offset.repository.js', () => offsets)
vi.mock('../calendar.repository.js', () => calendarRepo)
vi.mock('../calendar.my-work.repository.js', () => myWorkRepo)
vi.mock('../../layouts/layouts.repository.js', () => layoutsRepo)
vi.mock(
  '../../custom-fields/project-custom-fields.repository.js',
  () => projectCustomFieldsRepo
)
const { createCalendarRouter } = await import('../calendar.routes.js')
const calendarController = await import('../calendar.controller.js')

const tenant = {
  id: 'prjten_cal_1',
  organizationId: 'org_cal_1',
  triageProjectId: 'prj_triage_cal',
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

const project = {
  id: 'prj_cal_1',
  tenantId: tenant.id,
  name: 'Calendar Project',
  key: 'CAL',
  slug: 'calendar-project',
  description: null,
  leadUserId: null,
  status: 'active',
  health: 'on-track',
  startDate: null,
  targetDate: null,
  nextIssueNumber: 10,
  customerId: null,
  defaultWorkItemTypeId: null,
  position: 0,
  archivedAt: null,
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
  _count: { members: 0 },
}

const DAY = 86400
const WINDOW_START = 1788000000

function eventRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'prjev_1',
    tenantId: tenant.id,
    projectId: project.id,
    goalId: null,
    issueId: null,
    kind: 'event',
    title: 'Sprint planning',
    description: null,
    startsAt: 1788000000n,
    endsAt: 1788003600n,
    allDay: false,
    location: null,
    meetingUrl: null,
    createdBy: 'usr_1',
    recurrenceFreq: null,
    recurrenceInterval: null,
    recurrenceByWeekday: null,
    recurrenceUntil: null,
    recurrenceCount: null,
    createdAt: 1787900000,
    updatedAt: 1787900000,
    ...overrides,
  }
}

function attendeeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'prjeva_1',
    tenantId: tenant.id,
    eventId: 'prjev_1',
    userId: 'usr_2',
    response: 'invited',
    createdAt: 1787900000,
    updatedAt: 1787900000,
    ...overrides,
  }
}

function eventLink(overrides: Record<string, unknown> = {}) {
  return {
    eventId: 'prjev_1',
    tenantId: tenant.id,
    projectId: project.id,
    goalId: null,
    issueId: null,
    kind: 'event',
    createdAt: 1787900000n,
    updatedAt: 1787900000n,
    ...overrides,
  }
}

function workEvent(overrides: Record<string, unknown> = {}) {
  return {
    object: 'event',
    id: 'prjev_1',
    uid: 'uid_prjev_1',
    organizationId: 'org_cal_1',
    calendarId: 'cal_projects_1',
    context: { service: 'projects', resource: 'project', id: project.id },
    title: 'Sprint planning',
    description: null,
    location: null,
    meetingUrl: null,
    status: 'CONFIRMED',
    busyStatus: 'BUSY',
    allDay: false,
    startAt: 1788000000,
    endAt: 1788003600,
    timeZone: 'UTC',
    startDate: null,
    endDate: null,
    recurrenceRuleId: null,
    recurrenceId: null,
    participants: [],
    createdBy: 'usr_1',
    createdAt: 1787900000,
    updatedAt: 1787900000,
    ...overrides,
  }
}

function reminderRow(overrides: Record<string, unknown> = {}) {
  return {
    object: 'reminder',
    id: 'prjrem_1',
    organizationId: 'org_cal_1',
    context: { service: 'projects', resource: 'issue', id: 'iss_cal_a' },
    title: 'Issue reminder',
    note: null,
    remindAt: 1788000000,
    channel: 'in-app',
    timeZone: null,
    recurrenceRuleId: null,
    userId: 'usr_1',
    status: 'SCHEDULED',
    sentAt: null,
    dismissedAt: null,
    createdBy: 'usr_1',
    createdAt: 1787900000,
    updatedAt: 1787900000,
    ...overrides,
  }
}

function workListEnvelope(rows: unknown[]) {
  return {
    data: {
      object: 'list',
      data: rows,
      has_more: false,
      total_count: null,
      url: '/v1/organizations/org_cal_1/reminders',
    },
    error: null,
  }
}

function workRuleRow(overrides: Record<string, unknown> = {}) {
  return {
    object: 'recurrence_rule',
    id: 'rule_1',
    organizationId: 'org_cal_1',
    frequency: 'DAILY',
    interval: 1,
    byDay: [],
    byMonthDay: [],
    byMonth: [],
    count: null,
    untilAt: null,
    timeZone: 'UTC',
    weekStart: null,
    rrule: 'DTSTART:20260101T000000Z\nRRULE:FREQ=DAILY;INTERVAL=1',
    createdBy: 'usr_1',
    createdAt: 1787900000,
    updatedAt: 1787900000,
    ...overrides,
  }
}

/** Changes to events are made by a signed-in person, as the web app sends them. */
async function requestJson(
  method: string,
  path: string,
  body?: unknown,
  { person = method !== 'GET' && path.includes('/events') } = {}
) {
  const app = express()
  app.use(express.json())
  // As the service does, so one request shares its reads.
  app.use((_req, _res, next) => withRequestMemo(next))
  app.use('/v1/organizations/:organizationId', createCalendarRouter())
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-876-service-token': 'scoped-test-token',
        ...(person ? { 'x-actor-session-token': 'signed-in' } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

const noRows = { rows: [], totalCount: 0 }

/** What the Issue read answers: nothing, unless a section is given. */
function sections(overrides: Record<string, unknown> = {}) {
  return {
    assigned: noRows,
    created: noRows,
    agentWork: noRows,
    teamIssues: noRows,
    inProgress: noRows,
    due: noRows,
    completedToday: noRows,
    runs: [],
    activeExecutionIds: new Set<string>(),
    agentClosed: new Set<string>(),
    ...overrides,
  }
}

function workflowState(id: string, name: string, category: string) {
  return {
    id,
    tenantId: 'prjten_cal_1',
    teamId: null,
    key: id,
    name,
    category,
    color: 'gray',
    description: null,
    isDefault: false,
    position: 0,
    archivedAt: null,
    createdAt: 1787767200n,
    updatedAt: 1787767200n,
  }
}

beforeEach(() => {
  setProvidersForTest({
    work: { ...providers.work, workClient, ensurePrimaryCalendarId },
    identity: { ...providers.identity, ...signedIn },
  })
  layoutsRepo.listLayouts.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFields.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValues.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValuesForProjects.mockResolvedValue(
    []
  )
  vi.clearAllMocks()
  signedIn.verifySessionToken.mockResolvedValue({
    userId: 'usr_signed_in',
    organizationId: 'org_cal_1',
  })
  signedIn.resolveSessionAccess.mockResolvedValue({
    status: 'ok',
    access: {
      userId: 'usr_signed_in',
      organizationId: 'org_cal_1',
      modules: ['projects', 'calendar'],
      permissions: ['projects.view', 'projects.edit'],
      membershipId: 'mem_signed_in',
      organizationRole: 'owner',
      memberType: 'member',
    },
  })
  tenantsRepo.retrieveByOrganization.mockResolvedValue(tenant)
  projectsRepo.retrieve.mockResolvedValue(project)
  projectsRepo.retrieveByKey.mockResolvedValue(null)
  calendarRepo.listEvents.mockResolvedValue([])
  calendarRepo.listEventLinks.mockResolvedValue([])
  calendarRepo.retrieveEventLink.mockResolvedValue(null)
  calendarRepo.createEventLink.mockImplementation(async (params: unknown) => ({
    ...(params as Record<string, unknown>),
  }))
  calendarRepo.updateEventLink.mockImplementation(
    async (_tenant: string, _event: string, patch: unknown) => ({
      ...eventLink(),
      ...(patch as Record<string, unknown>),
    })
  )
  calendarRepo.retrieveEvent.mockResolvedValue(null)
  calendarRepo.listAttendeesForEvents.mockResolvedValue([])
  calendarRepo.retrieveAttendee.mockResolvedValue(null)
  calendarRepo.listAttendeesByUser.mockResolvedValue([])
  calendarRepo.listCalendarProjects.mockResolvedValue([])
  calendarRepo.listCalendarGoals.mockResolvedValue([])
  calendarRepo.listCalendarIssues.mockResolvedValue([])
  myWorkRepo.readMyWorkIssues.mockResolvedValue(sections())
  calendarRepo.listMyWorkGoals.mockResolvedValue({ rows: [], totalCount: 0 })
  workStructureRepo.listAllWorkflowStates.mockResolvedValue({
    states: [
      workflowState('wfs_backlog', 'Backlog', 'backlog'),
      workflowState('wfs_started', 'Doing', 'started'),
      workflowState('wfs_done', 'Shipped', 'completed'),
      workflowState('wfs_canceled', 'Dropped', 'canceled'),
    ],
    teams: [],
  })
  workClient.mockReturnValue({
    calendars: workCalendars,
    events: {
      list: workEvents.list,
      retrieve: workEvents.retrieve,
      create: workEvents.create,
      update: workEvents.update,
      delete: workEvents.delete,
      recurrence: {
        retrieve: workEvents.recurrenceRetrieve,
        set: workEvents.recurrenceSet,
        clear: workEvents.recurrenceClear,
      },
    },
    eventParticipants: workParticipants,
    reminders: {
      list: workReminders.list,
      retrieve: workReminders.retrieve,
      create: workReminders.create,
      update: workReminders.update,
      delete: workReminders.delete,
      recurrence: {
        retrieve: workReminders.recurrenceRetrieve,
        set: workReminders.recurrenceSet,
        clear: workReminders.recurrenceClear,
      },
    },
  })
  ensurePrimaryCalendarId.mockResolvedValue('cal_primary_1')
  workEvents.list.mockResolvedValue(workListEnvelope([]))
  workEvents.retrieve.mockResolvedValue({ data: workEvent(), error: null })
  workEvents.create.mockImplementation(
    async (_org: string, input: unknown) => ({
      data: workEvent({ ...(input as Record<string, unknown>) }),
      error: null,
    })
  )
  workEvents.update.mockImplementation(
    async (_org: string, _id: string, input: unknown) => ({
      data: workEvent({ ...(input as Record<string, unknown>) }),
      error: null,
    })
  )
  workEvents.delete.mockResolvedValue({
    data: { object: 'event', id: 'prjev_1', deleted: true },
    error: null,
  })
  workEvents.recurrenceRetrieve.mockResolvedValue({ data: null, error: null })
  workEvents.recurrenceClear.mockResolvedValue({
    data: workEvent(),
    error: null,
  })
  workParticipants.create.mockImplementation(
    async (_org: string, eventId: string, input: Record<string, unknown>) => ({
      data: {
        ...attendeeRow(),
        eventId,
        kind: input.kind,
        participantId: input.participantId,
        email: null,
        name: null,
        role: 'REQUIRED',
        status: input.status,
        delegatedTo: null,
        delegatedFrom: null,
        respondedAt: null,
        object: 'event_participant',
      },
      error: null,
    })
  )
  workParticipants.update.mockResolvedValue({
    data: {
      ...attendeeRow(),
      object: 'event_participant',
      kind: 'USER',
      participantId: 'usr_2',
      email: null,
      name: null,
      role: 'REQUIRED',
      status: 'ACCEPTED',
      delegatedTo: null,
      delegatedFrom: null,
      respondedAt: null,
    },
    error: null,
  })
  workParticipants.delete.mockResolvedValue({
    data: { object: 'event_participant', id: 'prjeva_1', deleted: true },
    error: null,
  })
  offsets.readOffsets.mockResolvedValue(new Map())
  workReminders.list.mockResolvedValue(workListEnvelope([]))
  workReminders.retrieve.mockResolvedValue({
    data: reminderRow(),
    error: null,
  })
  workReminders.create.mockImplementation(
    async (_org: string, input: unknown) => ({
      data: reminderRow({
        ...(input as Record<string, unknown>),
        context:
          (input as { context?: unknown }).context ?? reminderRow().context,
      }),
      error: null,
    })
  )
  workReminders.update.mockImplementation(
    async (_org: string, _id: string, input: unknown) => ({
      data: reminderRow({ ...(input as Record<string, unknown>) }),
      error: null,
    })
  )
  workReminders.delete.mockResolvedValue({
    data: { object: 'reminder', id: 'prjrem_1', deleted: true },
    error: null,
  })
  workReminders.recurrenceRetrieve.mockResolvedValue({
    data: null,
    error: null,
  })
})

describe('calendar events', () => {
  it('lists events with their attendees attached', async () => {
    calendarRepo.listEventLinks.mockResolvedValue([eventLink()])
    workEvents.list.mockResolvedValue(
      workListEnvelope([
        workEvent({
          participants: [
            {
              ...attendeeRow(),
              object: 'event_participant',
              kind: 'USER',
              participantId: 'usr_2',
              email: null,
              name: null,
              role: 'REQUIRED',
              status: 'NEEDS_ACTION',
              delegatedTo: null,
              delegatedFrom: null,
              respondedAt: null,
            },
          ],
        }),
      ])
    )
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/events'
    )
    expect(response.status).toBe(200)
    expect(response.body.data.data).toHaveLength(1)
    expect(response.body.data.data[0].object).toBe('projects.event')
    expect(response.body.data.data[0].attendees).toHaveLength(1)
    expect(response.body.data.data[0].attendees[0].userId).toBe('usr_2')
  })

  it('scopes the event list to the requested project', async () => {
    calendarRepo.listEventLinks.mockResolvedValue([eventLink()])
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/events?projectId=prj_cal_1'
    )
    expect(response.status).toBe(200)
    expect(workEvents.list).toHaveBeenCalledWith(
      'org_cal_1',
      { limit: 100 },
      {
        context: { service: 'projects', resource: 'project', id: 'prj_cal_1' },
      }
    )
  })

  it('reads two projects by record and never asks for one the person may not see', async () => {
    calendarRepo.listEventLinks.mockResolvedValue([
      eventLink({ eventId: 'prjev_1', projectId: 'prj_cal_1' }),
      eventLink({ eventId: 'prjev_2', projectId: 'prj_cal_2' }),
      eventLink({ eventId: 'prjev_3', projectId: 'prj_hidden' }),
    ])
    workEvents.list.mockImplementation(
      async (
        _org: string,
        _filter: unknown,
        caller: { context: { id: string } }
      ) =>
        workListEnvelope(
          [
            workEvent({ id: 'prjev_1' }),
            workEvent({
              id: 'prjev_2',
              context: {
                service: 'projects',
                resource: 'project',
                id: 'prj_cal_2',
              },
            }),
            workEvent({
              id: 'prjev_3',
              context: {
                service: 'projects',
                resource: 'project',
                id: 'prj_hidden',
              },
            }),
          ].filter((event) => event.context.id === caller.context.id)
        )
    )
    const app = express()
    app.get(
      '/v1/organizations/:organizationId/events',
      (_req, res, next) => {
        res.locals.projectAccessScope = {
          unrestricted: false,
          readableIds: new Set(['prj_cal_1', 'prj_cal_2']),
          writableIds: new Set(),
          hiddenIds: ['prj_hidden'],
        }
        next()
      },
      calendarController.listEvents
    )
    const response = await request(app).get(
      '/v1/organizations/org_cal_1/events'
    )

    expect(response.status).toBe(200)
    expect(
      response.body.data.data.map((event: { id: string }) => event.id)
    ).toEqual(['prjev_1', 'prjev_2'])
    expect(
      workEvents.list.mock.calls.map((call) => call[2].context.id)
    ).toEqual(['prj_cal_1', 'prj_cal_2'])
  })

  it('reads at most five projects from Work at once', async () => {
    calendarRepo.listEventLinks.mockResolvedValue(
      Array.from({ length: 12 }, (_, index) =>
        eventLink({ eventId: `prjev_${index}`, projectId: `prj_${index}` })
      )
    )
    let reading = 0
    let most = 0
    workEvents.list.mockImplementation(async () => {
      reading += 1
      most = Math.max(most, reading)
      await new Promise((resolve) => setTimeout(resolve, 2))
      reading -= 1
      return workListEnvelope([])
    })

    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/events'
    )

    expect(response.status).toBe(200)
    expect(workEvents.list).toHaveBeenCalledTimes(12)
    expect(most).toBe(5)
  })

  it.each([
    ['POST', '/events', { projectId: 'prj_cal_1', title: 'x', startsAt: 1 }],
    ['PATCH', '/events/prjev_1', { title: 'Renamed' }],
    ['PATCH', '/events/prjev_1', { kind: 'meeting' }],
    ['DELETE', '/events/prjev_1', undefined],
    ['POST', '/events/prjev_1/attendees', { userId: 'usr_2' }],
    ['PATCH', '/events/prjev_1/attendees/usr_2', { response: 'accepted' }],
    ['DELETE', '/events/prjev_1/attendees/usr_2', undefined],
  ])(
    'refuses %s %s with no signed-in person and stores nothing',
    async (method, path, body) => {
      calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
      const response = await requestJson(
        method,
        `/v1/organizations/org_cal_1${path}`,
        body,
        { person: false }
      )

      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('projects/forbidden')
      expect(workClient).not.toHaveBeenCalled()
      expect(ensurePrimaryCalendarId).not.toHaveBeenCalled()
      expect(calendarRepo.createEventLink).not.toHaveBeenCalled()
      expect(calendarRepo.updateEventLink).not.toHaveBeenCalled()
      expect(calendarRepo.deleteEventLink).not.toHaveBeenCalled()
    }
  )

  it.each([
    ['GET', undefined],
    ['PATCH', { title: 'Renamed' }],
    ['DELETE', undefined],
  ])(
    'does not find an event of another project on %s',
    async (method, body) => {
      calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
      workEvents.retrieve.mockResolvedValue({
        data: workEvent({
          context: {
            service: 'projects',
            resource: 'project',
            id: 'prj_other',
          },
        }),
        error: null,
      })
      const response = await requestJson(
        method,
        '/v1/organizations/org_cal_1/events/prjev_1',
        body
      )

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('projects/event-not-found')
      expect(workEvents.update).not.toHaveBeenCalled()
      expect(workEvents.delete).not.toHaveBeenCalled()
    }
  )

  it("creates on the signed-in person's primary calendar and names them on every change", async () => {
    const record = {
      context: { service: 'projects', resource: 'project', id: project.id },
    }
    const acting = { ...record, actingUserId: 'usr_signed_in' }
    workEvents.recurrenceSet.mockResolvedValue({
      data: workRuleRow(),
      error: null,
    })

    const created = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/events',
      {
        projectId: project.id,
        title: 'Weekly review',
        startsAt: 1788000000,
        recurrence: { freq: 'weekly' },
      }
    )
    expect(created.status).toBe(201)
    expect(ensurePrimaryCalendarId).toHaveBeenCalledWith(
      'org_cal_1',
      'usr_signed_in'
    )
    expect(workEvents.create).toHaveBeenCalledWith(
      'org_cal_1',
      expect.objectContaining({ createdBy: 'usr_signed_in' }),
      record
    )
    expect(workEvents.recurrenceSet.mock.calls[0]![3]).toEqual(acting)

    calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
    const updated = await requestJson(
      'PATCH',
      '/v1/organizations/org_cal_1/events/prjev_1',
      { title: 'Renamed', recurrence: null }
    )
    expect(updated.status).toBe(200)
    expect(workEvents.update).toHaveBeenCalledWith(
      'org_cal_1',
      'prjev_1',
      { title: 'Renamed' },
      acting
    )
    expect(workEvents.recurrenceClear).toHaveBeenCalledWith(
      'org_cal_1',
      'prjev_1',
      acting
    )

    const removed = await requestJson(
      'DELETE',
      '/v1/organizations/org_cal_1/events/prjev_1'
    )
    expect(removed.status).toBe(200)
    expect(workEvents.delete).toHaveBeenCalledWith(
      'org_cal_1',
      'prjev_1',
      'usr_signed_in',
      record
    )
  })

  it('creates an event inside a known project', async () => {
    calendarRepo.createEvent.mockImplementation(async (params: unknown) => ({
      ...(params as Record<string, unknown>),
    }))
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/events',
      { projectId: 'prj_cal_1', title: 'Launch review', startsAt: 1788000000 }
    )
    expect(response.status).toBe(201)
    expect(response.body.data.object).toBe('projects.event')
    expect(response.body.data.title).toBe('Launch review')
    expect(response.body.data.kind).toBe('event')
    expect(response.body.data.attendees).toEqual([])
  })

  it('rejects event creation for an unknown project', async () => {
    projectsRepo.retrieve.mockResolvedValue(null)
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/events',
      { projectId: 'prj_missing', title: 'Lost', startsAt: 1788000000 }
    )
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/project-not-found')
  })

  it('retrieves a single event', async () => {
    calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/events/prjev_1'
    )
    expect(response.status).toBe(200)
    expect(response.body.data.id).toBe('prjev_1')
  })

  it('returns 404 for an unknown event id', async () => {
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/events/prjev_missing'
    )
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/event-not-found')
  })

  it('updates an event title', async () => {
    calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
    const response = await requestJson(
      'PATCH',
      '/v1/organizations/org_cal_1/events/prjev_1',
      { title: 'Renamed planning' }
    )
    expect(response.status).toBe(200)
    expect(response.body.data.title).toBe('Renamed planning')
  })

  it('returns 404 when updating an unknown event', async () => {
    const response = await requestJson(
      'PATCH',
      '/v1/organizations/org_cal_1/events/prjev_missing',
      { title: 'Ghost' }
    )
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/event-not-found')
  })

  it('deletes an event with a tombstone', async () => {
    calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
    const response = await requestJson(
      'DELETE',
      '/v1/organizations/org_cal_1/events/prjev_1'
    )
    expect(response.status).toBe(200)
    expect(response.body.data).toEqual({
      object: 'projects.event',
      id: 'prjev_1',
      deleted: true,
    })
    expect(calendarRepo.deleteEventLink).toHaveBeenCalledWith(
      tenant.id,
      'prjev_1'
    )
  })

  it('returns 404 when deleting an unknown event', async () => {
    const response = await requestJson(
      'DELETE',
      '/v1/organizations/org_cal_1/events/prjev_missing'
    )
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/event-not-found')
  })

  it('fails closed before event access when tenant capability resolution is unavailable', async () => {
    tenantsRepo.retrieveByOrganization.mockResolvedValue(null)
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_unknown/events'
    )
    expect(response.status).toBe(503)
    expect(response.body.error.code).toBe('projects/identity-unavailable')
    expect(calendarRepo.listEventLinks).not.toHaveBeenCalled()
  })
})

describe('event attendees', () => {
  it('adds an attendee to an event', async () => {
    calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/events/prjev_1/attendees',
      { userId: 'usr_2', response: 'accepted' }
    )
    expect(response.status).toBe(201)
    expect(response.body.data.object).toBe('projects.event-attendee')
    expect(response.body.data.response).toBe('accepted')
  })

  it('rejects a duplicate attendee', async () => {
    calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
    workEvents.retrieve.mockResolvedValue({
      data: workEvent({
        participants: [
          {
            ...attendeeRow(),
            object: 'event_participant',
            kind: 'USER',
            participantId: 'usr_2',
            email: null,
            name: null,
            role: 'REQUIRED',
            status: 'NEEDS_ACTION',
            delegatedTo: null,
            delegatedFrom: null,
            respondedAt: null,
          },
        ],
      }),
      error: null,
    })
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/events/prjev_1/attendees',
      { userId: 'usr_2' }
    )
    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('projects/attendee-exists')
  })

  it('rejects attendees for an unknown event', async () => {
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/events/prjev_missing/attendees',
      { userId: 'usr_2' }
    )
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/event-not-found')
  })

  it('records an attendee response', async () => {
    calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
    workEvents.retrieve.mockResolvedValue({
      data: workEvent({
        participants: [
          {
            ...attendeeRow(),
            object: 'event_participant',
            kind: 'USER',
            participantId: 'usr_2',
            email: null,
            name: null,
            role: 'REQUIRED',
            status: 'NEEDS_ACTION',
            delegatedTo: null,
            delegatedFrom: null,
            respondedAt: null,
          },
        ],
      }),
      error: null,
    })
    const response = await requestJson(
      'PATCH',
      '/v1/organizations/org_cal_1/events/prjev_1/attendees/usr_2',
      { response: 'accepted' }
    )
    expect(response.status).toBe(200)
    expect(response.body.data.response).toBe('accepted')
  })

  it('returns 404 when the attendee row is missing', async () => {
    calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
    const response = await requestJson(
      'PATCH',
      '/v1/organizations/org_cal_1/events/prjev_1/attendees/usr_ghost',
      { response: 'accepted' }
    )
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/attendee-not-found')
  })

  it('removes an attendee with a tombstone', async () => {
    calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
    workEvents.retrieve.mockResolvedValue({
      data: workEvent({
        participants: [
          {
            ...attendeeRow(),
            object: 'event_participant',
            kind: 'USER',
            participantId: 'usr_2',
            email: null,
            name: null,
            role: 'REQUIRED',
            status: 'NEEDS_ACTION',
            delegatedTo: null,
            delegatedFrom: null,
            respondedAt: null,
          },
        ],
      }),
      error: null,
    })
    const response = await requestJson(
      'DELETE',
      '/v1/organizations/org_cal_1/events/prjev_1/attendees/usr_2'
    )
    expect(response.status).toBe(200)
    expect(response.body.data).toEqual({
      object: 'projects.event-attendee',
      id: 'prjeva_1',
      deleted: true,
    })
  })

  it('returns 404 when removing an unknown attendee', async () => {
    calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
    const response = await requestJson(
      'DELETE',
      '/v1/organizations/org_cal_1/events/prjev_1/attendees/usr_ghost'
    )
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/attendee-not-found')
  })
})

describe('Work event mapping regressions', () => {
  for (const [response, status] of [
    ['invited', 'NEEDS_ACTION'],
    ['accepted', 'ACCEPTED'],
    ['declined', 'DECLINED'],
    ['tentative', 'TENTATIVE'],
  ] as const) {
    it(`maps attendee creation ${response} to ${status}`, async () => {
      calendarRepo.retrieveEventLink.mockResolvedValue(eventLink())
      const result = await requestJson(
        'POST',
        '/v1/organizations/org_cal_1/events/prjev_1/attendees',
        { userId: 'usr_2', response }
      )
      expect(result.status).toBe(201)
      expect(result.body).toEqual({
        data: {
          object: 'projects.event-attendee',
          id: 'prjeva_1',
          eventId: 'prjev_1',
          userId: 'usr_2',
          response,
          createdAt: 1787900000,
          updatedAt: 1787900000,
        },
        error: null,
      })
      expect(workParticipants.create).toHaveBeenCalledWith(
        'org_cal_1',
        'prjev_1',
        {
          kind: 'USER',
          participantId: 'usr_2',
          status,
        },
        {
          context: {
            service: 'projects',
            resource: 'project',
            id: project.id,
          },
          actingUserId: 'usr_signed_in',
        }
      )
    })

    it(`maps Work attendee ${status} back to ${response}`, async () => {
      calendarRepo.listEventLinks.mockResolvedValue([eventLink()])
      workEvents.list.mockResolvedValue(
        workListEnvelope([
          workEvent({
            participants: [
              {
                ...attendeeRow(),
                object: 'event_participant',
                kind: 'USER',
                participantId: 'usr_2',
                email: null,
                name: null,
                role: 'REQUIRED',
                status,
                delegatedTo: null,
                delegatedFrom: null,
                respondedAt: null,
              },
            ],
          }),
        ])
      )
      const result = await requestJson(
        'GET',
        '/v1/organizations/org_cal_1/events'
      )
      expect(result.status).toBe(200)
      expect(result.body.data.data[0].attendees[0].response).toBe(response)
    })
  }

  for (const [allDay, meetingUrl] of [
    [false, null],
    [false, 'https://meet.example/review'],
    [true, null],
    [true, 'https://meet.example/review'],
  ] as const) {
    it(`creates ${allDay ? 'an all-day' : 'a timed'} event ${meetingUrl ? 'with' : 'without'} a meeting URL`, async () => {
      const result = await requestJson(
        'POST',
        '/v1/organizations/org_cal_1/events',
        {
          projectId: project.id,
          title: 'Launch review',
          startsAt: 1788000000,
          endsAt: 1788086400,
          allDay,
          meetingUrl,
        }
      )
      expect(result.status).toBe(201)
      expect(result.body.data.meetingUrl).toBe(meetingUrl)
      expect(workEvents.create).toHaveBeenCalledWith(
        'org_cal_1',
        expect.objectContaining({
          calendarId: 'cal_primary_1',
          allDay,
          meetingUrl,
        }),
        {
          context: { service: 'projects', resource: 'project', id: project.id },
        }
      )
    })
  }
})

describe('reminders', () => {
  it('lists reminders scoped to their creator through Work', async () => {
    workReminders.list.mockResolvedValue(workListEnvelope([reminderRow()]))
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/reminders?createdBy=usr_1'
    )
    expect(response.status).toBe(200)
    expect(workReminders.list).toHaveBeenCalledTimes(1)
    expect(workReminders.list).toHaveBeenCalledWith('org_cal_1', {
      actingUserId: 'usr_1',
      userId: 'usr_1',
      limit: 100,
    })
    expect(workReminders.recurrenceRetrieve).toHaveBeenCalledTimes(1)
    expect(workReminders.recurrenceRetrieve).toHaveBeenCalledWith(
      'org_cal_1',
      'prjrem_1',
      { context: reminderRow().context, actingUserId: 'usr_1' }
    )
    expect(response.body.data.data).toHaveLength(1)
    expect(response.body.data.data[0]).toEqual({
      object: 'projects.reminder',
      id: 'prjrem_1',
      tenantId: tenant.id,
      issueId: 'iss_cal_a',
      goalId: null,
      eventId: null,
      remindAt: 1788000000,
      offsetMinutesBeforeDue: null,
      recurrence: null,
      channel: 'in-app',
      createdBy: 'usr_1',
      active: true,
      createdAt: 1787900000,
      updatedAt: 1787900000,
    })
  })

  it('keeps reminders from other services out of the list', async () => {
    workReminders.list.mockResolvedValue(
      workListEnvelope([
        reminderRow(),
        reminderRow({
          id: 'prjrem_crm',
          context: { service: 'crm', resource: 'request', id: 'req_1' },
          createdBy: 'usr_1',
          userId: 'usr_1',
        }),
      ])
    )
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/reminders?createdBy=usr_1'
    )
    expect(response.status).toBe(200)
    expect(
      response.body.data.data.map((row: { id: string }) => row.id)
    ).toEqual(['prjrem_1'])
  })

  it('returns an empty list when Work has no reminders', async () => {
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/reminders?createdBy=usr_2'
    )
    expect(response.status).toBe(200)
    expect(response.body.data.data).toEqual([])
    expect(workReminders.list).toHaveBeenCalledTimes(1)
    expect(workReminders.list).toHaveBeenCalledWith('org_cal_1', {
      actingUserId: 'usr_2',
      userId: 'usr_2',
      limit: 100,
    })
  })

  it('requires the creator scope when listing reminders', async () => {
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/reminders'
    )
    expect(response.status).toBe(400)
    expect(workReminders.list).not.toHaveBeenCalled()
  })

  it('creates a reminder carrying the Projects issue context', async () => {
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/reminders',
      { issueId: 'iss_cal_a', remindAt: 1788000000, createdBy: 'usr_1' }
    )
    expect(response.status).toBe(201)
    expect(workReminders.create).toHaveBeenCalledTimes(1)
    const context = {
      service: 'projects',
      resource: 'issue',
      id: 'iss_cal_a',
    }
    expect(workReminders.create).toHaveBeenCalledWith(
      'org_cal_1',
      {
        context,
        title: 'Issue reminder',
        remindAt: 1788000000,
        channel: 'in-app',
        userId: 'usr_1',
        createdBy: 'usr_1',
      },
      // Work refuses a create that names no record.
      { context, actingUserId: 'usr_1' }
    )
    expect(response.body.data.object).toBe('projects.reminder')
    expect(response.body.data.issueId).toBe('iss_cal_a')
    expect(response.body.data.channel).toBe('in-app')
  })

  it('keeps the offset in Projects and sends the exact time to Work', async () => {
    calendarRepo.retrieveGoalTargetDate.mockResolvedValue({
      targetDate: 2100000000n,
    })
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/reminders',
      {
        goalId: 'ms_1',
        offsetMinutesBeforeDue: 60,
        createdBy: 'usr_1',
      }
    )
    expect(response.status).toBe(201)
    expect(workReminders.create).toHaveBeenCalledWith(
      'org_cal_1',
      expect.objectContaining({
        context: { service: 'projects', resource: 'goal', id: 'ms_1' },
        remindAt: 2099996400,
      }),
      expect.objectContaining({ actingUserId: 'usr_1' })
    )
    expect(response.body.data.remindAt).toBeNull()
    expect(response.body.data.offsetMinutesBeforeDue).toBe(60)
  })

  it('creates a recurring reminder through a Work recurrence rule', async () => {
    workReminders.recurrenceSet.mockResolvedValue({
      data: workRuleRow(),
      error: null,
    })
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/reminders',
      {
        eventId: 'prjev_1',
        remindAt: 1788000000,
        recurrence: { freq: 'daily', interval: 1 },
        createdBy: 'usr_1',
      }
    )
    expect(response.status).toBe(201)
    expect(workReminders.recurrenceSet).toHaveBeenCalledTimes(1)
    expect(workReminders.recurrenceSet).toHaveBeenCalledWith(
      'org_cal_1',
      'prjrem_1',
      { frequency: 'DAILY', interval: 1, timeZone: 'UTC' },
      expect.objectContaining({ actingUserId: 'usr_1' })
    )
    expect(response.body.data.recurrence).toEqual({
      freq: 'daily',
      interval: 1,
      byWeekday: [],
      until: null,
      count: null,
    })
  })

  it('keeps no one-time reminder when Work refuses the repeat', async () => {
    workReminders.recurrenceSet.mockResolvedValue({
      data: null,
      error: { code: 'work/session-forbidden', message: 'Refused.' },
    })
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/reminders',
      {
        issueId: 'iss_cal_a',
        remindAt: 1788000000,
        recurrence: { freq: 'daily', interval: 1 },
        createdBy: 'usr_1',
      }
    )
    expect(response.body.data).toBeNull()
    expect(workReminders.delete).toHaveBeenCalledWith(
      'org_cal_1',
      'prjrem_1',
      'usr_1',
      { context: reminderRow().context, actingUserId: 'usr_1' }
    )
  })

  it('maps a Work failure to a Projects error value instead of throwing', async () => {
    workReminders.list.mockResolvedValue({
      data: null,
      error: {
        code: 'work/reminder-not-found',
        message: 'The reminder does not exist.',
      },
    })
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/reminders?createdBy=usr_1'
    )
    expect(response.status).toBe(404)
    expect(response.body.data).toBeNull()
    expect(response.body.error.code).toBe('projects/reminder-not-found')
  })

  it('rejects a reminder without any target', async () => {
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/reminders',
      { remindAt: 1788000000, createdBy: 'usr_1' }
    )
    expect(response.status).toBe(400)
    expect(workReminders.create).not.toHaveBeenCalled()
  })

  it('rejects a reminder without any timing', async () => {
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/reminders',
      { issueId: 'iss_cal_a', createdBy: 'usr_1' }
    )
    expect(response.status).toBe(400)
    expect(workReminders.create).not.toHaveBeenCalled()
  })

  it('lets the creator update their reminder', async () => {
    const response = await requestJson(
      'PATCH',
      '/v1/organizations/org_cal_1/reminders/prjrem_1?userId=usr_1',
      { remindAt: 1788100000 }
    )
    expect(response.status).toBe(200)
    expect(workReminders.update).toHaveBeenCalledTimes(1)
    expect(workReminders.update).toHaveBeenCalledWith(
      'org_cal_1',
      'prjrem_1',
      {
        remindAt: 1788100000,
      },
      expect.objectContaining({ actingUserId: 'usr_1' })
    )
    expect(response.body.data.remindAt).toBe(1788100000)
  })

  it('changes status on the same record and refuses a move to another', async () => {
    const moved = await requestJson(
      'PATCH',
      '/v1/organizations/org_cal_1/reminders/prjrem_1?userId=usr_1',
      { goalId: 'ms_9', active: false }
    )
    expect(moved.status).toBe(400)
    expect(moved.body.error.message).toMatch(/cannot be moved/i)
    expect(workReminders.update).not.toHaveBeenCalled()

    const same = await requestJson(
      'PATCH',
      '/v1/organizations/org_cal_1/reminders/prjrem_1?userId=usr_1',
      { issueId: 'iss_cal_a', active: false }
    )
    expect(same.status).toBe(200)
    expect(workReminders.update).toHaveBeenCalledWith(
      'org_cal_1',
      'prjrem_1',
      { status: 'CANCELLED' },
      { context: reminderRow().context, actingUserId: 'usr_1' }
    )
  })

  it('forbids edits from anyone but the creator', async () => {
    const response = await requestJson(
      'PATCH',
      '/v1/organizations/org_cal_1/reminders/prjrem_1?userId=usr_2',
      { remindAt: 1788100000 }
    )
    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('projects/reminder-forbidden')
    expect(workReminders.update).not.toHaveBeenCalled()
  })

  it('returns 404 when updating an unknown reminder', async () => {
    workReminders.retrieve.mockResolvedValue({
      data: null,
      error: {
        code: 'work/reminder-not-found',
        message: 'Reminder not found.',
      },
    })
    const response = await requestJson(
      'PATCH',
      '/v1/organizations/org_cal_1/reminders/prjrem_missing?userId=usr_1',
      { remindAt: 1788100000 }
    )
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/reminder-not-found')
    expect(workReminders.update).not.toHaveBeenCalled()
    // Work also hides another person's reminder, whose offset must survive.
    expect(offsets.forgetOffset).toHaveBeenCalledWith(
      tenant.id,
      'prjrem_missing',
      'usr_1'
    )
  })

  it('treats a reminder from another service as not found', async () => {
    workReminders.retrieve.mockResolvedValue({
      data: reminderRow({
        context: { service: 'crm', resource: 'request', id: 'req_1' },
      }),
      error: null,
    })
    const response = await requestJson(
      'DELETE',
      '/v1/organizations/org_cal_1/reminders/prjrem_1?userId=usr_1'
    )
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/reminder-not-found')
    expect(workReminders.delete).not.toHaveBeenCalled()
  })

  it('lets the creator delete their reminder', async () => {
    const response = await requestJson(
      'DELETE',
      '/v1/organizations/org_cal_1/reminders/prjrem_1?userId=usr_1'
    )
    expect(response.status).toBe(200)
    expect(workReminders.delete).toHaveBeenCalledTimes(1)
    expect(workReminders.delete).toHaveBeenCalledWith(
      'org_cal_1',
      'prjrem_1',
      'usr_1',
      expect.objectContaining({ actingUserId: 'usr_1' })
    )
    expect(response.body.data).toEqual({
      object: 'projects.reminder',
      id: 'prjrem_1',
      deleted: true,
    })
  })

  it('forbids deletes from anyone but the creator', async () => {
    const response = await requestJson(
      'DELETE',
      '/v1/organizations/org_cal_1/reminders/prjrem_1?userId=usr_2'
    )
    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('projects/reminder-forbidden')
    expect(workReminders.delete).not.toHaveBeenCalled()
  })
})

describe('due reminders', () => {
  it('returns Work reminders due at the requested moment', async () => {
    workReminders.list.mockResolvedValue(
      workListEnvelope([
        reminderRow({ id: 'prjrem_due', remindAt: 1788000000 }),
        reminderRow({ id: 'prjrem_future', remindAt: 1789000000 }),
      ])
    )
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/reminders/due?at=1788000000'
    )
    expect(response.status).toBe(200)
    expect(workReminders.list).toHaveBeenCalledTimes(1)
    expect(workReminders.list).toHaveBeenCalledWith('org_cal_1', {
      callerService: 'projects',
      callerResources: ['issue', 'goal', 'event'],
      status: 'SCHEDULED',
      includeRecurrence: true,
      limit: 100,
    })
    expect(
      response.body.data.data.map((row: { id: string }) => row.id)
    ).toEqual(['prjrem_due'])
  })

  it('marks nothing as sent while computing dues', async () => {
    workReminders.list.mockResolvedValue(
      workListEnvelope([reminderRow({ remindAt: 1787000000 })])
    )
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/reminders/due?at=1788000000'
    )
    expect(response.status).toBe(200)
    expect(response.body.data.data).toHaveLength(1)
    expect(workReminders.update).not.toHaveBeenCalled()
    expect(workReminders.delete).not.toHaveBeenCalled()
    expect(workReminders.create).not.toHaveBeenCalled()
  })

  it('keeps a failed move pending and restores the schedule after a date is cleared', async () => {
    const { drainReminderOffsets } = await import('../calendar.service.js')
    const row = {
      tenantId: tenant.id,
      tenant: { organizationId: tenant.organizationId },
      reminderId: reminderRow().id,
      targetKind: 'issue',
      targetId: reminderRow().context.id,
      userId: 'usr_1',
      minutes: 2880,
      paused: false,
    }
    offsets.pendingOffsets.mockResolvedValue([row])
    calendarRepo.retrieveIssueDueDate.mockResolvedValue({
      dueDate: 2100259200n,
    })
    workReminders.retrieve.mockResolvedValue({
      data: reminderRow({ remindAt: 2099827200 }),
      error: null,
    })
    workReminders.update.mockResolvedValueOnce({
      data: null,
      error: { code: 'work/unavailable' },
    })
    expect(await drainReminderOffsets(10)).toMatchObject({ retrying: 1 })
    expect(offsets.finishOffset).not.toHaveBeenCalled()
    await drainReminderOffsets(10)
    expect(workReminders.update).toHaveBeenLastCalledWith(
      tenant.organizationId,
      row.reminderId,
      { status: 'SCHEDULED', remindAt: 2100086400 },
      expect.objectContaining({ context: reminderRow().context })
    )
    calendarRepo.retrieveIssueDueDate.mockResolvedValue({ dueDate: null })
    offsets.targetExists.mockResolvedValue(1)
    await drainReminderOffsets(10)
    expect(workReminders.update).toHaveBeenLastCalledWith(
      tenant.organizationId,
      row.reminderId,
      { status: 'CANCELLED' },
      expect.anything()
    )
    expect(offsets.finishOffset).toHaveBeenLastCalledWith(row, false, true)
    offsets.pendingOffsets.mockResolvedValue([{ ...row, paused: true }])
    workReminders.retrieve.mockResolvedValue({
      data: reminderRow({ status: 'CANCELLED' }),
      error: null,
    })
    calendarRepo.retrieveIssueDueDate.mockResolvedValue({
      dueDate: 2100000000n,
    })
    await drainReminderOffsets(10)
    expect(workReminders.update).toHaveBeenLastCalledWith(
      tenant.organizationId,
      row.reminderId,
      { status: 'SCHEDULED', remindAt: 2099827200 },
      expect.anything()
    )
  })

  it('rejects offsets that would already have fired', async () => {
    calendarRepo.retrieveIssueDueDate.mockResolvedValue({
      dueDate: BigInt(Math.floor(Date.now() / 1000) + 60),
    })
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/reminders',
      { issueId: 'iss_cal_a', createdBy: 'usr_1', offsetMinutesBeforeDue: 2880 }
    )
    expect(response.body.error.message).toMatch(/future/i)
    expect(workReminders.create).not.toHaveBeenCalled()
  })

  it('merges twenty offsets with one tenant-scoped read', async () => {
    const ids = Array.from({ length: 20 }, (_, i) => 'rem_' + i)
    workReminders.list.mockResolvedValue(
      workListEnvelope(ids.map((id) => reminderRow({ id })))
    )
    offsets.readOffsets.mockResolvedValue(new Map(ids.map((id) => [id, 2880])))
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/reminders?createdBy=usr_1'
    )
    expect(response.body.data.data).toHaveLength(20)
    expect(response.body.data.data[19].offsetMinutesBeforeDue).toBe(2880)
    expect(offsets.readOffsets).toHaveBeenCalledTimes(1)
    expect(offsets.readOffsets).toHaveBeenCalledWith(tenant.id, ids)
  })

  it('asks for a due date before creating an offset', async () => {
    calendarRepo.retrieveIssueDueDate.mockResolvedValue({ dueDate: null })
    const response = await requestJson(
      'POST',
      '/v1/organizations/org_cal_1/reminders',
      { issueId: 'iss_cal_a', createdBy: 'usr_1', offsetMinutesBeforeDue: 2880 }
    )
    expect(response.body.error.message).toMatch(/due date/i)
    expect(workReminders.create).not.toHaveBeenCalled()
  })

  it('reports a recurring reminder at its latest occurrence before at', async () => {
    workReminders.list.mockResolvedValue(
      workListEnvelope([
        reminderRow({
          id: 'prjrem_daily',
          remindAt: 1788000000,
          recurrenceRuleId: 'rule_1',
          recurrenceRule: workRuleRow(),
        }),
      ])
    )
    const response = await requestJson(
      'GET',
      `/v1/organizations/org_cal_1/reminders/due?at=${1788000000 + 2 * DAY + 12}`
    )
    expect(response.status).toBe(200)
    expect(response.body.data.data).toHaveLength(1)
    expect(response.body.data.data[0].dueAt).toBe(1788000000 + 2 * DAY)
    expect(response.body.data.data[0].recurrence).toEqual({
      freq: 'daily',
      interval: 1,
      byWeekday: [],
      until: null,
      count: null,
    })
  })

  it('skips a reminder with neither time nor offset', async () => {
    workReminders.list.mockResolvedValue(
      workListEnvelope([
        reminderRow({
          id: 'prjrem_empty',
          remindAt: null,
          offsetMinutesBeforeDue: null,
        }),
      ])
    )
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/reminders/due?at=1788000000'
    )
    expect(response.status).toBe(200)
    expect(response.body.data.data).toEqual([])
  })

  it('returns an empty list when Work has no reminders', async () => {
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/reminders/due?at=1788000000'
    )
    expect(response.status).toBe(200)
    expect(response.body.data.data).toEqual([])
  })

  it('maps a Work list failure to a Projects error value', async () => {
    workReminders.list.mockResolvedValue({
      data: null,
      error: { code: 'work/invalid-response', message: 'Bad gateway.' },
    })
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/reminders/due?at=1788000000'
    )
    expect(response.status).toBe(500)
    expect(response.body.data).toBeNull()
    expect(response.body.error.code).toBe('projects/internal-error')
  })
})

describe('calendar read model', () => {
  function seedMergeWindow() {
    calendarRepo.listCalendarProjects.mockResolvedValue([
      {
        id: 'prj_cal_1',
        name: 'Calendar Project',
        startDate: BigInt(WINDOW_START),
        targetDate: BigInt(WINDOW_START + 5 * DAY),
      },
    ])
    calendarRepo.listCalendarGoals.mockResolvedValue([
      {
        id: 'ms_1',
        projectId: 'prj_cal_1',
        name: 'Goal one',
        startDate: BigInt(WINDOW_START + DAY),
        targetDate: BigInt(WINDOW_START + 2 * DAY),
      },
    ])
    calendarRepo.listCalendarIssues.mockResolvedValue([
      {
        id: 'iss_cal_a',
        projectId: 'prj_cal_1',
        identifier: 'CAL-1',
        title: 'Dated work item',
        status: 'todo',
        dueDate: BigInt(WINDOW_START + 3 * DAY),
        plannedStartDate: BigInt(WINDOW_START + DAY),
        plannedFinishDate: BigInt(WINDOW_START + 2 * DAY),
      },
    ])
    calendarRepo.listEventLinks.mockResolvedValue([
      eventLink({ eventId: 'prjev_plain' }),
      eventLink({ eventId: 'prjev_meet', kind: 'meeting' }),
      eventLink({ eventId: 'prjev_daily' }),
    ])
    workEvents.list.mockResolvedValue(
      workListEnvelope([
        workEvent({
          id: 'prjev_plain',
          title: 'Plain event',
          startAt: WINDOW_START + 4 * DAY,
          endAt: WINDOW_START + 4 * DAY + 3600,
        }),
        workEvent({
          id: 'prjev_meet',
          title: 'Team sync',
          startAt: WINDOW_START + DAY,
          endAt: WINDOW_START + DAY + 1800,
        }),
        workEvent({
          id: 'prjev_daily',
          title: 'Daily standup',
          startAt: WINDOW_START,
          endAt: WINDOW_START + 900,
          recurrenceRuleId: 'rule_1',
        }),
      ])
    )
    workEvents.recurrenceRetrieve.mockImplementation(
      async (_org: string, id: string) => ({
        data: id === 'prjev_daily' ? workRuleRow() : null,
        error: null,
      })
    )
  }

  it('merges projects, goals, work items, events and meetings', async () => {
    seedMergeWindow()
    const response = await requestJson(
      'GET',
      `/v1/organizations/org_cal_1/calendar?from=${WINDOW_START}&to=${WINDOW_START + 5 * DAY}`
    )
    expect(response.status).toBe(200)
    const entries = response.body.data.entries as Array<{
      kind: string
      id: string
      issueIdentifier?: string
    }>
    const kinds = new Set(entries.map((entry) => entry.kind))
    expect(kinds).toEqual(
      new Set(['project', 'goal', 'work-item', 'event', 'meeting'])
    )
    const workItems = entries.filter((entry) => entry.kind === 'work-item')
    expect(workItems).toHaveLength(2)
    for (const item of workItems) {
      expect(item.issueIdentifier).toBe('CAL-1')
    }
  })

  it('emits one entry for an event without recurrence', async () => {
    seedMergeWindow()
    const response = await requestJson(
      'GET',
      `/v1/organizations/org_cal_1/calendar?from=${WINDOW_START}&to=${WINDOW_START + 5 * DAY}`
    )
    const entries = response.body.data.entries as Array<{ id: string }>
    expect(entries.filter((entry) => entry.id === 'prjev_plain')).toHaveLength(
      1
    )
  })

  it('expands recurring occurrences with href-safe ids inside the window', async () => {
    seedMergeWindow()
    const response = await requestJson(
      'GET',
      `/v1/organizations/org_cal_1/calendar?from=${WINDOW_START}&to=${WINDOW_START + 2 * DAY}`
    )
    const entries = response.body.data.entries as Array<{ id: string }>
    const standups = entries.filter((entry) =>
      entry.id.startsWith('prjev_daily-')
    )
    expect(standups).toHaveLength(3)
    for (const entry of standups) {
      expect(entry.id).toMatch(/^[A-Za-z0-9_-]+$/)
    }
  })

  it('sorts entries by occurrence start', async () => {
    seedMergeWindow()
    const response = await requestJson(
      'GET',
      `/v1/organizations/org_cal_1/calendar?from=${WINDOW_START}&to=${WINDOW_START + 5 * DAY}`
    )
    const starts = (
      response.body.data.entries as Array<{ occurrenceStart: number }>
    ).map((entry) => entry.occurrenceStart)
    const sorted = [...starts].sort((a, b) => a - b)
    expect(starts).toEqual(sorted)
  })

  it('filters entries by kind', async () => {
    seedMergeWindow()
    const response = await requestJson(
      'GET',
      `/v1/organizations/org_cal_1/calendar?from=${WINDOW_START}&to=${WINDOW_START + 5 * DAY}&kinds=event`
    )
    expect(response.status).toBe(200)
    const entries = response.body.data.entries as Array<{ kind: string }>
    expect(entries.length).toBeGreaterThan(0)
    for (const entry of entries) {
      expect(entry.kind).toBe('event')
    }
  })

  it('rejects unknown calendar kinds', async () => {
    const response = await requestJson(
      'GET',
      `/v1/organizations/org_cal_1/calendar?from=${WINDOW_START}&to=${WINDOW_START + DAY}&kinds=birthday`
    )
    expect(response.status).toBe(400)
  })

  it('rejects an inverted window', async () => {
    const response = await requestJson(
      'GET',
      `/v1/organizations/org_cal_1/calendar?from=${WINDOW_START + DAY}&to=${WINDOW_START}`
    )
    expect(response.status).toBe(400)
  })

  it('returns 404 for an unknown calendar project', async () => {
    projectsRepo.retrieve.mockResolvedValue(null)
    const response = await requestJson(
      'GET',
      `/v1/organizations/org_cal_1/calendar?from=${WINDOW_START}&to=${WINDOW_START + DAY}&projectId=prj_missing`
    )
    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('projects/project-not-found')
  })
})

describe('my work', () => {
  function issueRow(overrides: Record<string, unknown> = {}) {
    return {
      id: 'iss_cal_a',
      projectId: 'prj_cal_1',
      projectKey: 'CAL',
      identifier: 'CAL-1',
      title: 'My work item',
      workflowState: { name: 'Doing', category: 'started' },
      priority: 'high',
      dueDate: null,
      plannedStartDate: null,
      plannedFinishDate: null,
      updatedAt: 1788000000n,
      ...overrides,
    }
  }

  function agentRow(overrides: Record<string, unknown> = {}) {
    return issueRow({
      execution: { id: 'agex_1', status: 'running', startedAt: 1788000100n },
      ...overrides,
    })
  }

  /** The seeded assigned Issue, and whatever else a test reads. */
  function seedSections(overrides: Record<string, unknown> = {}) {
    myWorkRepo.readMyWorkIssues.mockResolvedValue(
      sections({
        assigned: { rows: [issueRow()], totalCount: 1 },
        ...overrides,
      })
    )
  }

  function seedMyWork() {
    seedSections()
    calendarRepo.listEventLinks.mockResolvedValue([
      eventLink({ eventId: 'prjev_future' }),
      eventLink({ eventId: 'prjev_past' }),
    ])
    workEvents.list.mockResolvedValue(
      workListEnvelope([
        workEvent({
          id: 'prjev_future',
          startAt: 2000000000,
          endAt: 2000003600,
          participants: [
            {
              ...attendeeRow(),
              object: 'event_participant',
              kind: 'USER',
              participantId: 'usr_1',
              email: null,
              name: null,
              role: 'REQUIRED',
              status: 'ACCEPTED',
              delegatedTo: null,
              delegatedFrom: null,
              respondedAt: null,
            },
          ],
        }),
        workEvent({
          id: 'prjev_past',
          startAt: 1000000000,
          endAt: 1000003600,
          participants: [
            {
              ...attendeeRow(),
              id: 'prjeva_2',
              object: 'event_participant',
              kind: 'USER',
              participantId: 'usr_1',
              email: null,
              name: null,
              role: 'REQUIRED',
              status: 'ACCEPTED',
              delegatedTo: null,
              delegatedFrom: null,
              respondedAt: null,
            },
          ],
        }),
      ])
    )
    workReminders.list.mockResolvedValue(
      workListEnvelope([
        reminderRow({ id: 'prjrem_mine', remindAt: 1000000000 }),
        reminderRow({
          id: 'prjrem_theirs',
          createdBy: 'usr_other',
          userId: 'usr_other',
          remindAt: 1000000000,
        }),
        reminderRow({ id: 'prjrem_later', remindAt: 4000000000 }),
      ])
    )
  }

  it('returns assigned issues, upcoming events and due reminders', async () => {
    seedMyWork()
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work?userId=usr_1'
    )
    expect(response.status).toBe(200)
    expect(response.body.data.object).toBe('my-work')
    expect(response.body.data.userId).toBe('usr_1')
    expect(
      response.body.data.assigned.items.map(
        (issue: { identifier: string }) => issue.identifier
      )
    ).toEqual(['CAL-1'])
    expect(response.body.data.modules).toEqual({
      issues: true,
      goals: true,
    })
    expect(response.body.data.sectionErrors).toEqual({})

    const schedule = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work/schedule?userId=usr_1'
    )
    expect(schedule.body.data.object).toBe('my-work-schedule')
    expect(schedule.body.data.sectionErrors).toEqual({})
    expect(
      schedule.body.data.upcomingEvents.map((event: { id: string }) => event.id)
    ).toEqual(['prjev_future'])
    expect(
      schedule.body.data.dueReminders.map(
        (reminder: { id: string }) => reminder.id
      )
    ).toEqual(['prjrem_mine'])
  })

  it('answers without asking Work, so a slow or silent Work cannot delay it', async () => {
    seedMyWork()
    const silent = () => new Promise<never>(() => {})
    workEvents.list.mockImplementation(silent)
    workReminders.list.mockImplementation(silent)

    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work?userId=usr_1'
    )

    expect(response.status).toBe(200)
    expect(response.body.data.assigned.items).toHaveLength(1)
    expect(response.body.data).not.toHaveProperty('dueReminders')
    expect(workEvents.list).not.toHaveBeenCalled()
    expect(workReminders.list).not.toHaveBeenCalled()
  })

  it('asks Work only for reminders up to the end of tomorrow, with their rules', async () => {
    seedMyWork()
    await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work/schedule?userId=usr_1'
    )

    expect(workReminders.list).toHaveBeenCalledTimes(1)
    expect(workReminders.list).toHaveBeenCalledWith(
      'org_cal_1',
      expect.objectContaining({
        userId: 'usr_1',
        status: 'SCHEDULED',
        includeRecurrence: true,
        remindThrough:
          (Math.floor(Date.now() / 1000 / DAY) + 2) * DAY,
      })
    )
  })

  it('reads the Issue sections once, for the user and their access', async () => {
    seedMyWork()
    await requestJson('GET', '/v1/organizations/org_cal_1/my-work?userId=usr_1')

    expect(myWorkRepo.readMyWorkIssues).toHaveBeenCalledTimes(1)
    expect(myWorkRepo.readMyWorkIssues).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'prjten_cal_1',
        userId: 'usr_1',
        access: {
          readableProjectIds: null,
          allowUnassignedWorkspace: true,
        },
      })
    )
  })

  it('shows each Issue with the name and category of its state', async () => {
    seedMyWork()
    seedSections({
      assigned: {
        rows: [
          issueRow({
            workflowState: {
              name: 'Underway (renamed)',
              category: 'started',
            },
          }),
        ],
        totalCount: 1,
      },
    })
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work?userId=usr_1'
    )

    expect(response.body.data.assigned.items).toMatchObject([
      {
        identifier: 'CAL-1',
        status: 'Underway (renamed)',
        statusCategory: 'started',
        projectKey: 'CAL',
        priority: 'high',
        updatedAt: 1788000000,
      },
    ])
  })

  it('shows Issues created by me or by an agent I launched in their own section', async () => {
    seedMyWork()
    seedSections({
      created: {
        rows: [
          issueRow({ id: 'iss_mine', identifier: 'CAL-5' }),
          issueRow({ id: 'iss_agent', identifier: 'CAL-6' }),
        ],
        totalCount: 2,
      },
    })
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work?userId=usr_1'
    )

    expect(response.body.data.created).toMatchObject({
      totalCount: 2,
      hasMore: false,
    })
    expect(
      response.body.data.created.items.map(
        (issue: { identifier: string }) => issue.identifier
      )
    ).toEqual(['CAL-5', 'CAL-6'])
    expect(response.body.data.assigned.items).toHaveLength(1)
  })

  it('shows the Issue a running Execution of mine is working on, with that Execution', async () => {
    seedMyWork()
    seedSections({
      agentWork: {
        rows: [agentRow({ id: 'iss_agent', identifier: 'CAL-7' })],
        totalCount: 1,
      },
    })
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work?userId=usr_1'
    )

    expect(response.body.data.agentWork.items).toMatchObject([
      {
        identifier: 'CAL-7',
        execution: { id: 'agex_1', status: 'running', startedAt: 1788000100 },
      },
    ])
  })

  it('says when a section holds more than it shows', async () => {
    seedMyWork()
    seedSections({ assigned: { rows: [issueRow()], totalCount: 73 } })
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work?userId=usr_1'
    )

    expect(response.body.data.assigned).toMatchObject({
      totalCount: 73,
      hasMore: true,
    })
  })

  it('passes the readable projects into the queries instead of filtering afterwards', async () => {
    seedMyWork()
    const { getMyWork } = await import('../calendar.service.js')
    const result = await getMyWork(
      'org_cal_1',
      'usr_1',
      ['issues'],
      undefined,
      {
        readableProjectIds: ['prj_cal_1'],
        allowUnassignedWorkspace: false,
      }
    )

    expect(result.error).toBeNull()
    expect(myWorkRepo.readMyWorkIssues).toHaveBeenCalledWith(
      expect.objectContaining({
        access: {
          readableProjectIds: ['prj_cal_1'],
          allowUnassignedWorkspace: false,
        },
      })
    )
  })

  it('reports every Issue section as failed when the Issue read fails, and keeps the rest', async () => {
    seedMyWork()
    myWorkRepo.readMyWorkIssues.mockRejectedValue(new Error('down'))
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work?userId=usr_1'
    )

    expect(response.status).toBe(200)
    expect(Object.keys(response.body.data.sectionErrors).sort()).toEqual([
      'agentWork',
      'assigned',
      'completedToday',
      'created',
      'delegated',
      'due',
      'inProgress',
      'needsYou',
      'teamIssues',
    ])
    expect(response.body.data.sectionStates.assigned).toBe('unavailable')
    expect(response.body.data.assigned.items).toEqual([])
    expect(response.body.data.sectionStates.assignedGoals).toBe('empty')
  })

  it('reports the issues module as off without querying Issues', async () => {
    seedMyWork()
    disableModules('issues')
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work?userId=usr_1'
    )

    expect(response.body.data.modules).toEqual({
      issues: false,
      goals: true,
    })
    expect(myWorkRepo.readMyWorkIssues).not.toHaveBeenCalled()
    expect(response.body.data.assigned.items).toEqual([])
  })

  it('excludes other users reminders and past events', async () => {
    seedMyWork()
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work/schedule?userId=usr_1'
    )
    const reminderIds = response.body.data.dueReminders.map(
      (reminder: { id: string }) => reminder.id
    )
    expect(reminderIds).not.toContain('prjrem_theirs')
    expect(reminderIds).not.toContain('prjrem_later')
    const eventIds = response.body.data.upcomingEvents.map(
      (event: { id: string }) => event.id
    )
    expect(eventIds).not.toContain('prjev_past')
  })

  function closedRow(overrides: Record<string, unknown> = {}) {
    return {
      ...issueRow({ workflowStateId: undefined }),
      workflowState: { name: 'Shipped', category: 'completed' },
      ...overrides,
    }
  }

  function delegatedRun(overrides: Record<string, unknown> = {}) {
    return {
      runId: 'run_1',
      runStatus: 'implementing',
      runCompletedAt: null,
      issue: closedRow({
        id: 'iss_d1',
        identifier: 'CAL-10',
        workflowState: { name: 'Doing', category: 'started' },
      }),
      latestExecution: {
        id: 'agex_1',
        status: 'running',
        startedAt: 1788000100n,
      },
      hasOpenDecision: false,
      ...overrides,
    }
  }

  const myWorkUrl = '/v1/organizations/org_cal_1/my-work?userId=usr_1'
  const scheduleUrl =
    '/v1/organizations/org_cal_1/my-work/schedule?userId=usr_1'

  it('refuses a subject other than the caller and accepts the caller', async () => {
    seedMyWork()
    const other = await requestJson('GET', `${myWorkUrl}&subject=usr_2`)
    expect(other.status).toBe(403)
    expect(other.body.error.code).toBe('projects/forbidden')
    const own = await requestJson('GET', `${myWorkUrl}&subject=usr_1`)
    expect(own.status).toBe(200)
    expect(own.body.data.scope).toBe('user')
  })

  it('splits due work into overdue and the next seven days, overdue first', async () => {
    seedMyWork()
    const now = Math.floor(Date.now() / 1000)
    seedSections({
      due: {
        rows: [
          issueRow({ id: 'iss_soon', dueDate: now + 3600 }),
          issueRow({ id: 'iss_late', dueDate: now - 86_400 }),
        ],
        totalCount: 2,
      },
    })
    const response = await requestJson('GET', myWorkUrl)

    expect(
      response.body.data.due.items.map(
        (item: { id: string; dueBucket: string }) => [item.id, item.dueBucket]
      )
    ).toEqual([
      ['iss_late', 'overdue'],
      ['iss_soon', 'soon'],
    ])
  })

  it('gives each delegated Issue its agent state from the shared presence set', async () => {
    seedMyWork()
    const now = Math.floor(Date.now() / 1000)
    const run = (id: string, overrides: Record<string, unknown>) =>
      delegatedRun({
        runId: `run_${id}`,
        issue: closedRow({
          id: `iss_${id}`,
          identifier: `CAL-${id}`,
          workflowState: { name: 'Doing', category: 'started' },
        }),
        ...overrides,
      })
    const runs = [
      run('running', {
        latestExecution: { id: 'agex_live', status: 'running', startedAt: 5n },
      }),
      run('stale', {
        latestExecution: { id: 'agex_old', status: 'running', startedAt: 4n },
      }),
      run('approval', { hasOpenDecision: true }),
      run('failed', {
        latestExecution: { id: 'agex_f', status: 'killed', startedAt: 3n },
      }),
      run('review', {
        runStatus: 'completed',
        runCompletedAt: BigInt(now - 3600),
        latestExecution: { id: 'agex_c', status: 'completed', startedAt: 2n },
      }),
      run('canceled', { runStatus: 'canceled' }),
      run('between', { latestExecution: null }),
    ]
    seedSections({
      runs,
      activeExecutionIds: new Set(['agex_live']),
      agentClosed: new Set(['iss_review']),
    })
    const response = await requestJson('GET', myWorkUrl)

    expect(
      response.body.data.delegated.items.map(
        (item: { identifier: string; agentState: string }) => [
          item.identifier,
          item.agentState,
        ]
      )
    ).toEqual([
      ['CAL-approval', 'needs-approval'],
      ['CAL-failed', 'failed'],
      ['CAL-stale', 'stale'],
      ['CAL-review', 'ready-for-review'],
      ['CAL-running', 'running'],
      ['CAL-canceled', 'canceled'],
    ])
    expect(response.body.data.needsYou).toEqual({ count: 1 })
    expect(response.body.data.delegated.items[0]).toMatchObject({
      runId: 'run_approval',
      statusCategory: 'started',
    })
  })

  it('shows one delegated row per Issue, the newest Run', async () => {
    seedMyWork()
    seedSections({
      runs: [
        delegatedRun({ runId: 'run_new' }),
        delegatedRun({ runId: 'run_old', hasOpenDecision: true }),
      ],
    })
    const response = await requestJson('GET', myWorkUrl)

    expect(response.body.data.delegated.items).toHaveLength(1)
    expect(response.body.data.delegated.items[0]).toMatchObject({
      runId: 'run_new',
      agentState: 'stale',
    })
  })

  it('lists what was completed today by me or by my agents', async () => {
    seedMyWork()
    seedSections({
      completedToday: {
        rows: [
          {
            issue: closedRow(),
            completedBy: 'agent',
            completedAt: 1788000500,
          },
        ],
        totalCount: 1,
      },
    })
    const response = await requestJson('GET', myWorkUrl)

    const [{ userId, startOfToday, now }] =
      myWorkRepo.readMyWorkIssues.mock.calls[0]!
    expect(userId).toBe('usr_1')
    // No time zone preference is stored, so the day starts at UTC midnight.
    expect(startOfToday % 86_400).toBe(0)
    expect(now - startOfToday).toBeLessThan(86_400)
    expect(response.body.data.completedToday.items[0]).toMatchObject({
      statusCategory: 'completed',
      completedBy: 'agent',
      completedAt: 1788000500,
    })
  })

  it('builds the agenda from today and tomorrow, and states every section', async () => {
    seedMyWork()
    const response = await requestJson('GET', myWorkUrl)
    const schedule = await requestJson('GET', scheduleUrl)

    // The seeded events and reminders sit years from now, so the agenda is empty.
    expect(schedule.body.data.agenda).toEqual({
      items: [],
      totalCount: 0,
      hasMore: false,
    })
    expect(response.body.data.sectionStates).toEqual({
      assigned: 'ok',
      teamIssues: 'empty',
      assignedGoals: 'empty',
      created: 'empty',
      agentWork: 'empty',
      needsYou: 'empty',
      inProgress: 'empty',
      delegated: 'empty',
      due: 'empty',
      completedToday: 'empty',
    })
    expect(schedule.body.data.sectionStates).toEqual({
      upcomingEvents: 'ok',
      dueReminders: 'ok',
      agenda: 'empty',
    })
  })

  it('marks Goals not_configured when the Goals module is off', async () => {
    seedMyWork()
    disableModules('goals')
    const response = await requestJson('GET', myWorkUrl)
    expect(response.body.data.sectionStates.assignedGoals).toBe(
      'not_configured'
    )
  })

  it('marks calendar sections not_configured when calendar is off', async () => {
    seedMyWork()
    disableModules('calendar')
    const response = await requestJson('GET', scheduleUrl)

    expect(response.body.data.sectionStates).toMatchObject({
      agenda: 'not_configured',
      upcomingEvents: 'not_configured',
      dueReminders: 'not_configured',
    })
  })

  it('marks Issue sections not_configured when the issues module is off', async () => {
    seedMyWork()
    disableModules('issues')
    const response = await requestJson('GET', myWorkUrl)

    expect(response.body.data.sectionStates).toMatchObject({
      delegated: 'not_configured',
      due: 'not_configured',
      completedToday: 'not_configured',
      inProgress: 'not_configured',
      needsYou: 'not_configured',
    })
    expect(myWorkRepo.readMyWorkIssues).not.toHaveBeenCalled()
  })

  it('marks events and the agenda unavailable when Work fails', async () => {
    seedMyWork()
    workEvents.list.mockResolvedValue({
      data: null,
      error: { code: 'work/unavailable' },
    })
    const response = await requestJson('GET', scheduleUrl)

    expect(response.body.data.sectionStates).toMatchObject({
      upcomingEvents: 'unavailable',
      agenda: 'unavailable',
    })
  })

  it('requires the user scope', async () => {
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work'
    )
    expect(response.status).toBe(400)
  })

  it('preserves reminders when events fail', async () => {
    seedMyWork()
    workEvents.list.mockResolvedValue({
      data: null,
      error: { code: 'work/unavailable' },
    })
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work/schedule?userId=usr_1'
    )

    expect(response.status).toBe(200)
    expect(
      response.body.data.dueReminders.map(
        (reminder: { id: string }) => reminder.id
      )
    ).toEqual(['prjrem_mine'])
    expect(response.body.data.upcomingEvents).toEqual([])
    const failure = {
      code: 'projects/internal-error',
      message: 'Something went wrong. Please try again.',
    }
    expect(response.body.data.sectionErrors).toEqual({
      upcomingEvents: failure,
      agenda: failure,
    })
  })

  it('loads assignments without contacting Work when calendar is disabled', async () => {
    seedMyWork()
    disableModules('calendar')
    disableModules('calendar')
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work?userId=usr_1'
    )

    expect(response.status).toBe(200)
    expect(myWorkRepo.readMyWorkIssues).toHaveBeenCalledTimes(1)
    expect(response.body.data.modules).toEqual({
      issues: true,
      goals: true,
    })
    expect(response.body.data.assigned.items).toHaveLength(1)
    const schedule = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work/schedule?userId=usr_1'
    )
    expect(schedule.body.data.modules).toEqual({ calendar: false })
    expect(schedule.body.data.upcomingEvents).toEqual([])
    expect(schedule.body.data.dueReminders).toEqual([])
    expect(workEvents.list).not.toHaveBeenCalled()
    expect(workReminders.list).not.toHaveBeenCalled()
  })

  it('says reminders could not be read, and keeps the events', async () => {
    seedMyWork()
    workReminders.list.mockResolvedValue({
      data: null,
      error: { code: 'work/unavailable' },
    })
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work/schedule?userId=usr_1'
    )

    expect(response.status).toBe(200)
    expect(
      response.body.data.upcomingEvents.map((event: { id: string }) => event.id)
    ).toEqual(['prjev_future'])
    expect(response.body.data.sectionErrors.dueReminders.code).toBe(
      'projects/internal-error'
    )
    expect(response.body.data.sectionErrors.dueReminders).not.toHaveProperty(
      'httpStatus'
    )
  })

  it('includes events the user created without requiring self-invitation', async () => {
    seedMyWork()
    workEvents.list.mockResolvedValue(
      workListEnvelope([
        workEvent({
          id: 'prjev_future',
          startAt: 2000000000,
          endAt: 2000003600,
        }),
        workEvent({
          id: 'prjev_past',
          createdBy: 'usr_other',
          startAt: 2000000000,
          endAt: 2000003600,
        }),
      ])
    )
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work/schedule?userId=usr_1'
    )

    expect(
      response.body.data.upcomingEvents.map((event: { id: string }) => event.id)
    ).toEqual(['prjev_future'])
  })

  it('excludes declined invitations and canceled events', async () => {
    seedMyWork()
    workEvents.list.mockResolvedValue(
      workListEnvelope([
        workEvent({
          id: 'prjev_future',
          startAt: 2000000000,
          endAt: 2000003600,
          status: 'CANCELLED',
        }),
        workEvent({
          id: 'prjev_past',
          startAt: 2000000000,
          endAt: 2000003600,
          participants: [
            {
              ...attendeeRow(),
              kind: 'USER',
              participantId: 'usr_1',
              status: 'DECLINED',
            },
          ],
        }),
      ])
    )
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work/schedule?userId=usr_1'
    )

    expect(response.body.data.upcomingEvents).toEqual([])
  })

  it('shows the next recurring occurrence after the original event is past', async () => {
    seedMyWork()
    const start = Math.floor(Date.now() / 1000) - DAY
    workEvents.list.mockResolvedValue(
      workListEnvelope([
        workEvent({
          id: 'prjev_future',
          startAt: start,
          endAt: start + 3600,
          recurrenceRuleId: 'rule_1',
        }),
      ])
    )
    workEvents.recurrenceRetrieve.mockResolvedValue({
      data: workRuleRow({ frequency: 'DAILY' }),
      error: null,
    })
    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work/schedule?userId=usr_1'
    )

    expect(response.body.data.upcomingEvents).toHaveLength(1)
    expect(response.body.data.upcomingEvents[0]).toMatchObject({
      id: 'prjev_future',
      startsAt: start + DAY,
      endsAt: start + DAY + 3600,
    })
  })

  it('makes no Work call for each event or reminder', async () => {
    const now = Math.floor(Date.now() / 1000)
    // Twenty events: the first five are the person's, three of those repeat.
    const events = Array.from({ length: 20 }, (_, index) => {
      const startAt = index < 5 ? now + 10 * DAY + index : now - DAY + index
      return workEvent({
        id: `prjev_${index}`,
        startAt,
        endAt: startAt + 3600,
        createdBy: index < 5 ? 'usr_1' : 'usr_other',
        recurrenceRuleId: index < 3 ? `rule_${index}` : null,
      })
    })
    const links = events.map((event) => eventLink({ eventId: event.id }))
    seedSections()
    calendarRepo.listEventLinks.mockResolvedValue(links)
    calendarRepo.retrieveEventLink.mockImplementation(
      async (_tenant: string, eventId: string) =>
        links.find((link) => link.eventId === eventId) ?? null
    )
    workEvents.list.mockResolvedValue(workListEnvelope(events))
    workEvents.retrieve.mockImplementation(
      async (_org: string, eventId: string) => ({
        data: events.find((event) => event.id === eventId),
        error: null,
      })
    )
    workEvents.recurrenceRetrieve.mockResolvedValue({
      data: workRuleRow(),
      error: null,
    })
    workReminders.list.mockResolvedValue(
      workListEnvelope([
        ...[5, 6, 7, 8].map((index) =>
          reminderRow({
            id: `prjrem_event_${index}`,
            context: {
              service: 'projects',
              resource: 'event',
              id: `prjev_${index}`,
            },
            remindAt: now - DAY + index - 30 * 60,
          })
        ),
        reminderRow({
          id: 'prjrem_repeats',
          remindAt: now - 3600,
          recurrenceRuleId: 'rule_due',
          recurrenceRule: workRuleRow(),
        }),
        ...[1, 2].map((index) =>
          reminderRow({
            id: `prjrem_next_month_${index}`,
            remindAt: now + 30 * DAY,
            recurrenceRuleId: `rule_later_${index}`,
            recurrenceRule: workRuleRow(),
          })
        ),
      ])
    )

    const response = await requestJson(
      'GET',
      '/v1/organizations/org_cal_1/my-work/schedule?userId=usr_1'
    )

    expect(response.body.data.sectionErrors).toEqual({})
    expect(
      response.body.data.upcomingEvents.map((event: { id: string }) => event.id)
    ).toEqual(['prjev_0', 'prjev_1', 'prjev_2', 'prjev_3', 'prjev_4'])
    expect(
      response.body.data.dueReminders.map(
        (reminder: { id: string; dueAt: number }) => [
          reminder.id,
          reminder.dueAt,
        ]
      )
    ).toEqual([
      ...[5, 6, 7, 8].map((index) => [
        `prjrem_event_${index}`,
        now - DAY + index - 30 * 60,
      ]),
      ['prjrem_repeats', now - 3600],
    ])
    // One list for the project and one for the reminders, which carries their
    // rules, then a rule for each repeating event that is shown.
    expect({
      eventLists: workEvents.list.mock.calls.length,
      eventReads: workEvents.retrieve.mock.calls.length,
      eventRules: workEvents.recurrenceRetrieve.mock.calls.length,
      reminderLists: workReminders.list.mock.calls.length,
      reminderRules: workReminders.recurrenceRetrieve.mock.calls.length,
    }).toEqual({
      eventLists: 1,
      eventReads: 0,
      eventRules: 3,
      reminderLists: 1,
      reminderRules: 0,
    })
  })
})

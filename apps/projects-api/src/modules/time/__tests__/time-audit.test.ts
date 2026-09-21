import express from 'express'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../../http/error-handler.js'

const {
  layoutsRepo,
  projectCustomFieldsRepo,
  tenantsRepo,
  projectsRepo,
  workStructureRepo,
  milestoneDetailsRepo,
  milestoneListRepo,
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
  timeRepo,
  automation,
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
  workStructureRepo: { seedPreset: vi.fn() },
  milestoneDetailsRepo: {
    milestoneProgress: vi.fn(),
    listMilestoneComments: vi.fn(),
    retrieveMilestoneComment: vi.fn(),
    createMilestoneComment: vi.fn(),
    updateMilestoneComment: vi.fn(),
    deleteMilestoneComment: vi.fn(),
    listMilestoneEvents: vi.fn(),
    createMilestoneEvent: vi.fn(),
    listMilestoneCustomFields: vi.fn(),
    retrieveMilestoneCustomField: vi.fn(),
    retrieveMilestoneCustomFieldByKey: vi.fn(),
    createMilestoneCustomField: vi.fn(),
    updateMilestoneCustomField: vi.fn(),
    archiveMilestoneCustomField: vi.fn(),
    listMilestoneCustomFieldValues: vi.fn(),
    upsertMilestoneCustomFieldValue: vi.fn(),
    clearMilestoneCustomFieldValue: vi.fn(),
  },
  milestoneListRepo: { listOrganizationMilestones: vi.fn() },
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
    findRelationBetween: vi.fn(),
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
    listGanttMilestones: vi.fn(),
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
    createReminder: vi.fn(),
    listRemindersByCreator: vi.fn(),
    listActiveReminders: vi.fn(),
    retrieveReminder: vi.fn(),
    updateReminder: vi.fn(),
    deleteReminder: vi.fn(),
    listCalendarProjects: vi.fn(),
    listCalendarMilestones: vi.fn(),
    listCalendarIssues: vi.fn(),
    listAssignedIssues: vi.fn(),
    retrieveIssueDueDate: vi.fn(),
    retrieveMilestoneTargetDate: vi.fn(),
    retrieveEventStart: vi.fn(),
  },
  automation: { appendOutboxEvent: vi.fn() },
  timeRepo: {
    transaction: vi.fn(),
    createTimeEntry: vi.fn(),
    listTimeEntries: vi.fn(),
    retrieveTimeEntry: vi.fn(),
    retrieveRunningEntry: vi.fn(),
    updateTimeEntry: vi.fn(),
    softDeleteTimeEntry: vi.fn(),
    stopRunningEntry: vi.fn(),
    startTimerAtomic: vi.fn(),
    listTimesheetEntries: vi.fn(),
    attachEntriesToTimesheet: vi.fn(),
    setEntriesApprovalForTimesheet: vi.fn(),
    listEntriesForSummary: vi.fn(),
    createTimesheet: vi.fn(),
    listTimesheets: vi.fn(),
    retrieveTimesheet: vi.fn(),
    updateTimesheet: vi.fn(),
    updateTimesheetIfStatus: vi.fn(),
    createTimesheetEvent: vi.fn(),
    listTimesheetEvents: vi.fn(),
  },
}))

vi.mock('../../tenants/tenants.repository.js', () => tenantsRepo)
vi.mock('../../projects/projects.repository.js', () => projectsRepo)
vi.mock(
  '../../work-structure/work-structure.repository.js',
  () => workStructureRepo
)
vi.mock(
  '../../work-structure/milestone-details.repository.js',
  () => milestoneDetailsRepo
)
vi.mock(
  '../../work-structure/milestone-list.repository.js',
  () => milestoneListRepo
)
vi.mock('../../work-structure/task-lists.repository.js', () => taskListsRepo)
vi.mock('../../work-structure/cycles.repository.js', () => cyclesRepo)
vi.mock('../../work-structure/work-item-type-access.js', () => typeAccess)
vi.mock('../../issues/issues.repository.js', () => issuesRepo)
vi.mock('../../issues/issue-links.repository.js', () => issueLinksRepo)
vi.mock('../../labels/labels.repository.js', () => labelsRepo)
vi.mock('../../comments/comments.repository.js', () => commentsRepo)
vi.mock('../../projects/gantt.repository.js', () => ganttRepo)
vi.mock('../../projects/baselines.repository.js', () => baselinesRepo)
vi.mock('../../calendar/calendar.repository.js', () => calendarRepo)
vi.mock('../time.repository.js', () => timeRepo)
vi.mock('../../automation/index.js', () => automation)

vi.mock('../../layouts/layouts.repository.js', () => layoutsRepo)
vi.mock(
  '../../custom-fields/project-custom-fields.repository.js',
  () => projectCustomFieldsRepo
)
const service = await import('../time.service.js')
const { createTimeRouter } = await import('../time.routes.js')

const tenant = {
  id: 'prjten_time_1',
  organizationId: 'org_time_1',
  triageProjectId: 'prj_triage_time',
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

const project = {
  id: 'prj_time_1',
  tenantId: tenant.id,
  name: 'Time Project',
  key: 'TIME',
  slug: 'time-project',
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

const T0 = 1788000000

function entryRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tme_1',
    tenantId: tenant.id,
    projectId: project.id,
    issueId: null,
    milestoneId: null,
    taskListId: null,
    userId: 'usr_1',
    startedAt: BigInt(T0),
    endedAt: BigInt(T0 + 3600),
    durationMinutes: 60,
    billable: false,
    note: null,
    approvalStatus: 'draft',
    timesheetId: null,
    createdBy: 'usr_1',
    deletedAt: null,
    deletedBy: null,
    deletionReason: null,
    createdAt: BigInt(T0),
    updatedAt: BigInt(T0),
    ...overrides,
  }
}

function runningEntryRow(overrides: Record<string, unknown> = {}) {
  return entryRow({
    id: 'tme_running_1',
    endedAt: null,
    durationMinutes: null,
    ...overrides,
  })
}

function timesheetRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tsh_1',
    tenantId: tenant.id,
    userId: 'usr_1',
    periodStart: BigInt(T0 - 86400),
    periodEnd: BigInt(T0 + 86400),
    status: 'draft',
    submittedAt: null,
    decidedAt: null,
    decidedBy: null,
    note: null,
    createdAt: BigInt(T0 - 86400),
    updatedAt: BigInt(T0 - 86400),
    ...overrides,
  }
}

function timesheetEventRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tshe_1',
    tenantId: tenant.id,
    timesheetId: 'tsh_1',
    actorUserId: 'usr_1',
    fromStatus: 'draft',
    toStatus: 'submitted',
    note: null,
    createdAt: BigInt(T0),
    ...overrides,
  }
}

async function requestJson(path: string, method: string, body?: unknown) {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId', createTimeRouter())
  app.use(errorHandler)
  const server = app.listen(0)
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-internal-key': 'test-internal-key',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

function org(path: string) {
  return `/v1/organizations/org_time_1${path}`
}

beforeEach(() => {
  layoutsRepo.listLayouts.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFields.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValues.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValuesForProjects.mockResolvedValue([])
  vi.clearAllMocks()
  process.env.PROJECTS_INTERNAL_KEY = 'test-internal-key'
  tenantsRepo.retrieveByOrganization.mockResolvedValue(tenant)
  projectsRepo.retrieve.mockResolvedValue(project)
  projectsRepo.retrieveByKey.mockResolvedValue(null)
  timeRepo.createTimeEntry.mockImplementation(async (params: Record<string, unknown>) => entryRow({ ...params }))
  timeRepo.transaction.mockImplementation(
    async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({ client: {}, createTimeEntry: timeRepo.createTimeEntry })
  )
  timeRepo.listTimeEntries.mockResolvedValue([])
  timeRepo.retrieveTimeEntry.mockResolvedValue(null)
  timeRepo.retrieveRunningEntry.mockResolvedValue(null)
  timeRepo.updateTimeEntry.mockImplementation(
    async (_tenantId: string, id: string, patch: Record<string, unknown>) =>
      entryRow({ id, ...patch })
  )
  timeRepo.softDeleteTimeEntry.mockResolvedValue(entryRow())
  timeRepo.stopRunningEntry.mockImplementation(
    async (tenantId: string, id: string, patch: Record<string, unknown>) =>
      entryRow({ id, ...patch })
  )
  timeRepo.startTimerAtomic.mockImplementation(
    async (params: Record<string, unknown>) => ({
      stopped: null,
      started: runningEntryRow({ ...params, id: params.id }),
    })
  )
  timeRepo.listTimesheetEntries.mockResolvedValue([])
  timeRepo.attachEntriesToTimesheet.mockResolvedValue(0)
  timeRepo.setEntriesApprovalForTimesheet.mockResolvedValue(0)
  timeRepo.listEntriesForSummary.mockResolvedValue([])
  timeRepo.createTimesheet.mockImplementation(async (params: Record<string, unknown>) => timesheetRow({ ...params }))
  timeRepo.listTimesheets.mockResolvedValue([])
  timeRepo.retrieveTimesheet.mockResolvedValue(null)
  timeRepo.updateTimesheet.mockImplementation(
    async (_tenantId: string, id: string, patch: Record<string, unknown>) =>
      timesheetRow({ id, ...patch })
  )
  timeRepo.updateTimesheetIfStatus.mockImplementation(
    async (_tenantId: string, id: string, patch: Record<string, unknown>) =>
      timesheetRow({ id, ...patch })
  )
  timeRepo.createTimesheetEvent.mockImplementation(async (params: Record<string, unknown>) => timesheetEventRow({ ...params }))
  timeRepo.listTimesheetEvents.mockResolvedValue([])
})

describe('audit: positive durations', () => {
  it('rejects a manual entry whose window has zero duration', async () => {
    // ARRANGE — a zero-length window carries no trustworthy effort
    // ACT — create with endedAt equal to startedAt
    const result = await service.createTimeEntry('org_time_1', {
      userId: 'usr_1',
      projectId: project.id,
      startedAt: T0,
      endedAt: T0,
    })

    // ASSERT — rejected as a value, never written
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(timeRepo.createTimeEntry).not.toHaveBeenCalled()
  })

  it('rejects an explicit zero durationMinutes on create', async () => {
    // ARRANGE — override of zero on an hour-long window
    // ACT
    const result = await service.createTimeEntry('org_time_1', {
      userId: 'usr_1',
      projectId: project.id,
      startedAt: T0,
      endedAt: T0 + 3600,
      durationMinutes: 0,
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(timeRepo.createTimeEntry).not.toHaveBeenCalled()
  })

  it('rejects an absurd computed duration beyond a year of minutes', async () => {
    // ARRANGE — a 400-day window computes past the 525600 cap
    // ACT
    const result = await service.createTimeEntry('org_time_1', {
      userId: 'usr_1',
      projectId: project.id,
      startedAt: T0,
      endedAt: T0 + 400 * 86400,
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(timeRepo.createTimeEntry).not.toHaveBeenCalled()
  })

  it('forces createdBy to the entry owner and ignores a spoofed value', async () => {
    // ARRANGE — caller claims another user created the entry
    // ACT
    const result = await service.createTimeEntry('org_time_1', {
      userId: 'usr_1',
      projectId: project.id,
      startedAt: T0,
      endedAt: T0 + 3600,
      createdBy: 'usr_spoof',
    })

    // ASSERT — stored authorship follows the asserted owner
    expect(result.error).toBeNull()
    expect(result.data?.createdBy).toBe('usr_1')
    expect(timeRepo.createTimeEntry).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'usr_1', createdBy: 'usr_1' })
    )
  })
})

describe('audit: update coherence', () => {
  it('rejects an update that collapses the entry window to zero', async () => {
    // ARRANGE
    timeRepo.retrieveTimeEntry.mockResolvedValueOnce(entryRow())

    // ACT — shrink endedAt onto startedAt
    const result = await service.updateTimeEntry('org_time_1', 'tme_1', {
      userId: 'usr_1',
      endedAt: T0,
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(timeRepo.updateTimeEntry).not.toHaveBeenCalled()
  })

  it('rejects an explicit zero durationMinutes on update', async () => {
    // ARRANGE
    timeRepo.retrieveTimeEntry.mockResolvedValueOnce(entryRow())

    // ACT
    const result = await service.updateTimeEntry('org_time_1', 'tme_1', {
      userId: 'usr_1',
      durationMinutes: 0,
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(timeRepo.updateTimeEntry).not.toHaveBeenCalled()
  })

  it('forces duration to null when an entry is reopened into a running timer', async () => {
    // ARRANGE — completed entry reopened by clearing endedAt
    timeRepo.retrieveTimeEntry.mockResolvedValueOnce(entryRow())
    timeRepo.retrieveRunningEntry.mockResolvedValueOnce(null)

    // ACT
    const result = await service.updateTimeEntry('org_time_1', 'tme_1', {
      userId: 'usr_1',
      endedAt: null,
      durationMinutes: 60,
    })

    // ASSERT — a running entry never carries a stale duration
    expect(result.error).toBeNull()
    expect(timeRepo.updateTimeEntry).toHaveBeenCalledWith(
      tenant.id,
      'tme_1',
      expect.objectContaining({ endedAt: null, durationMinutes: null })
    )
  })

  it('recomputes duration instead of storing null on a completed entry', async () => {
    // ARRANGE
    timeRepo.retrieveTimeEntry.mockResolvedValueOnce(entryRow())

    // ACT — explicit null duration with a real window
    await service.updateTimeEntry('org_time_1', 'tme_1', {
      userId: 'usr_1',
      durationMinutes: null,
    })

    // ASSERT — completed entries always carry a duration
    expect(timeRepo.updateTimeEntry).toHaveBeenCalledWith(
      tenant.id,
      'tme_1',
      expect.objectContaining({ durationMinutes: 60 })
    )
  })

  it('refuses to reopen a second running timer for the same user', async () => {
    // ARRANGE — another entry is already running
    timeRepo.retrieveTimeEntry.mockResolvedValueOnce(entryRow())
    timeRepo.retrieveRunningEntry.mockResolvedValueOnce(
      runningEntryRow({ id: 'tme_other_running' })
    )

    // ACT — clear endedAt on tme_1 while tme_other_running runs
    const result = await service.updateTimeEntry('org_time_1', 'tme_1', {
      userId: 'usr_1',
      endedAt: null,
    })

    // ASSERT — second running timer is a conflict, not a 500
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timer-conflict')
    expect(timeRepo.updateTimeEntry).not.toHaveBeenCalled()
  })

  it('maps a unique-violation on update to timer-conflict instead of throwing', async () => {
    // ARRANGE — the partial unique index fires under a race
    timeRepo.retrieveTimeEntry.mockResolvedValueOnce(entryRow())
    timeRepo.retrieveRunningEntry.mockResolvedValueOnce(null)
    timeRepo.updateTimeEntry.mockRejectedValueOnce(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
    )

    // ACT
    const result = await service.updateTimeEntry('org_time_1', 'tme_1', {
      userId: 'usr_1',
      endedAt: null,
    })

    // ASSERT — registered 409, never an unhandled exception
    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/timer-conflict',
      message: 'Another timer operation is already in progress for this user.',
      httpStatus: 409,
      description: 'Another timer is already running for this user.',
    })
  })

  it('returns 404 when the updated row belongs to another tenant', async () => {
    // ARRANGE — repository returns a foreign-tenant row
    timeRepo.retrieveTimeEntry.mockResolvedValueOnce(entryRow())
    timeRepo.updateTimeEntry.mockResolvedValueOnce(
      entryRow({ tenantId: 'prjten_other' })
    )

    // ACT
    const result = await service.updateTimeEntry('org_time_1', 'tme_1', {
      userId: 'usr_1',
      note: 'cross-tenant write attempt',
    })

    // ASSERT — never leaks the foreign row
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/time-entry-not-found')
  })

  it('scopes entry retrieval to the resolved tenant', async () => {
    // ARRANGE — repository finds nothing in this tenant
    timeRepo.retrieveTimeEntry.mockResolvedValueOnce(null)

    // ACT — id exists only in another tenant
    const result = await service.retrieveTimeEntry('org_time_1', 'tme_foreign')

    // ASSERT — 404, not the foreign row
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/time-entry-not-found')
    expect(timeRepo.retrieveTimeEntry).toHaveBeenCalledWith(
      tenant.id,
      'tme_foreign'
    )
  })
})

describe('audit: timer races and locks', () => {
  it('maps a unique-violation on start to timer-conflict', async () => {
    // ARRANGE — two starts race; the backstop index fires
    timeRepo.startTimerAtomic.mockRejectedValueOnce(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
    )

    // ACT
    const result = await service.startTimer('org_time_1', {
      userId: 'usr_1',
      projectId: project.id,
    })

    // ASSERT — registered 409 rather than a 500
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timer-conflict')
  })

  it('reports the timer conflict over HTTP with a 409', async () => {
    // ARRANGE
    timeRepo.startTimerAtomic.mockRejectedValueOnce(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
    )

    // ACT
    const response = await requestJson(
      org('/time-entries/timer/start'),
      'POST',
      { userId: 'usr_1', projectId: project.id }
    )

    // ASSERT
    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('projects/timer-conflict')
  })

  it('rejects a start that would stop the previous timer before it began', async () => {
    // ARRANGE — new start precedes the running timer start
    timeRepo.retrieveRunningEntry.mockResolvedValueOnce(
      runningEntryRow({ startedAt: BigInt(T0 + 3600) })
    )

    // ACT
    const result = await service.startTimer('org_time_1', {
      userId: 'usr_1',
      projectId: project.id,
      startedAt: T0,
    })

    // ASSERT — inversion rejected before any write
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(timeRepo.startTimerAtomic).not.toHaveBeenCalled()
  })

  it('scopes the running-timer lookup to the resolved tenant on start', async () => {
    // ACT
    await service.startTimer('org_time_1', {
      userId: 'usr_1',
      projectId: project.id,
    })

    // ASSERT — lookup never crosses tenants
    expect(timeRepo.retrieveRunningEntry).toHaveBeenCalledWith(
      tenant.id,
      'usr_1'
    )
  })

  it('refuses to stop an entry locked by a submitted timesheet', async () => {
    // ARRANGE — running entry attached to a submitted sheet
    timeRepo.retrieveRunningEntry.mockResolvedValueOnce(
      runningEntryRow({ timesheetId: 'tsh_1' })
    )
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(
      timesheetRow({ status: 'submitted' })
    )

    // ACT
    const result = await service.stopTimer('org_time_1', {
      userId: 'usr_1',
      endedAt: T0 + 3600,
    })

    // ASSERT — locked entries are immutable
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/time-entry-locked')
    expect(timeRepo.stopRunningEntry).not.toHaveBeenCalled()
  })

  it('reports timer-not-found when the conditional stop loses a race', async () => {
    // ARRANGE — a concurrent stop already closed the timer
    timeRepo.retrieveRunningEntry.mockResolvedValueOnce(
      runningEntryRow({ startedAt: BigInt(T0) })
    )
    timeRepo.stopRunningEntry.mockResolvedValueOnce(null)

    // ACT
    const result = await service.stopTimer('org_time_1', {
      userId: 'usr_1',
      endedAt: T0 + 3600,
    })

    // ASSERT — second stop 404s instead of double-writing
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timer-not-found')
  })

  it('rejects a zero-duration stop', async () => {
    // ARRANGE — stop stamped exactly at the start
    timeRepo.retrieveRunningEntry.mockResolvedValueOnce(
      runningEntryRow({ startedAt: BigInt(T0) })
    )

    // ACT
    const result = await service.stopTimer('org_time_1', {
      userId: 'usr_1',
      endedAt: T0,
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(timeRepo.stopRunningEntry).not.toHaveBeenCalled()
  })
})

describe('audit: timesheet attachment guards', () => {
  it('refuses to attach a running entry to a timesheet', async () => {
    // ARRANGE
    timeRepo.retrieveTimeEntry.mockResolvedValueOnce(
      entryRow({ id: 'tme_run', endedAt: null, durationMinutes: null })
    )

    // ACT
    const result = await service.createTimesheet('org_time_1', {
      userId: 'usr_1',
      periodStart: T0 - 86400,
      periodEnd: T0 + 86400,
      entryIds: ['tme_run'],
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(timeRepo.createTimesheet).not.toHaveBeenCalled()
  })

  it('refuses to attach a non-draft entry to a new timesheet', async () => {
    // ARRANGE — entry already submitted elsewhere
    timeRepo.retrieveTimeEntry.mockResolvedValueOnce(
      entryRow({ id: 'tme_sub', approvalStatus: 'submitted' })
    )

    // ACT
    const result = await service.createTimesheet('org_time_1', {
      userId: 'usr_1',
      periodStart: T0 - 86400,
      periodEnd: T0 + 86400,
      entryIds: ['tme_sub'],
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(timeRepo.createTimesheet).not.toHaveBeenCalled()
  })

  it('auto-attach skips running and non-draft entries', async () => {
    // ARRANGE — period scan finds mixed entries
    const sheet = timesheetRow()
    timeRepo.createTimesheet.mockResolvedValueOnce(sheet)
    timeRepo.listTimeEntries.mockResolvedValueOnce([
      entryRow({ id: 'tme_run', endedAt: null, durationMinutes: null }),
      entryRow({ id: 'tme_sub', approvalStatus: 'submitted' }),
      entryRow({ id: 'tme_ok' }),
    ])
    timeRepo.listTimesheetEntries.mockResolvedValueOnce([
      entryRow({ id: 'tme_ok', timesheetId: 'tsh_1' }),
    ])

    // ACT — entryIds omitted, so the period scan attaches
    const result = await service.createTimesheet('org_time_1', {
      userId: 'usr_1',
      periodStart: T0 - 86400,
      periodEnd: T0 + 86400,
    })

    // ASSERT — only the draft completed entry attaches
    expect(result.error).toBeNull()
    expect(timeRepo.attachEntriesToTimesheet).toHaveBeenCalledWith(
      tenant.id,
      ['tme_ok'],
      sheet.id,
      expect.any(BigInt)
    )
  })
})

describe('audit: every illegal timesheet transition', () => {
  it('refuses submit from a submitted timesheet', async () => {
    // ARRANGE
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(
      timesheetRow({ status: 'submitted' })
    )

    // ACT
    const result = await service.submitTimesheet('org_time_1', 'tsh_1', {
      userId: 'usr_1',
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.updateTimesheetIfStatus).not.toHaveBeenCalled()
  })

  it('refuses submit from an approved timesheet', async () => {
    // ARRANGE
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(
      timesheetRow({ status: 'approved' })
    )

    // ACT
    const result = await service.submitTimesheet('org_time_1', 'tsh_1', {
      userId: 'usr_1',
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.updateTimesheetIfStatus).not.toHaveBeenCalled()
  })

  it('refuses approve from a draft timesheet', async () => {
    // ARRANGE
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(timesheetRow())

    // ACT
    const result = await service.approveTimesheet('org_time_1', 'tsh_1', {
      decidedBy: 'usr_lead',
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.updateTimesheetIfStatus).not.toHaveBeenCalled()
  })

  it('refuses approve from an approved timesheet', async () => {
    // ARRANGE
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(
      timesheetRow({ status: 'approved' })
    )

    // ACT
    const result = await service.approveTimesheet('org_time_1', 'tsh_1', {
      decidedBy: 'usr_lead',
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.updateTimesheetIfStatus).not.toHaveBeenCalled()
  })

  it('refuses approve from a rejected timesheet', async () => {
    // ARRANGE
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(
      timesheetRow({ status: 'rejected' })
    )

    // ACT
    const result = await service.approveTimesheet('org_time_1', 'tsh_1', {
      decidedBy: 'usr_lead',
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.updateTimesheetIfStatus).not.toHaveBeenCalled()
  })

  it('refuses reject from a draft timesheet', async () => {
    // ARRANGE
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(timesheetRow())

    // ACT
    const result = await service.rejectTimesheet('org_time_1', 'tsh_1', {
      decidedBy: 'usr_lead',
      note: 'Needs work',
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.updateTimesheetIfStatus).not.toHaveBeenCalled()
  })

  it('refuses reject from an approved timesheet', async () => {
    // ARRANGE
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(
      timesheetRow({ status: 'approved' })
    )

    // ACT
    const result = await service.rejectTimesheet('org_time_1', 'tsh_1', {
      decidedBy: 'usr_lead',
      note: 'Too late',
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.updateTimesheetIfStatus).not.toHaveBeenCalled()
  })

  it('refuses reject from a rejected timesheet', async () => {
    // ARRANGE
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(
      timesheetRow({ status: 'rejected' })
    )

    // ACT
    const result = await service.rejectTimesheet('org_time_1', 'tsh_1', {
      decidedBy: 'usr_lead',
      note: 'Again',
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.updateTimesheetIfStatus).not.toHaveBeenCalled()
  })

  it('refuses recall from a draft timesheet', async () => {
    // ARRANGE
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(timesheetRow())

    // ACT
    const result = await service.recallTimesheet('org_time_1', 'tsh_1', {
      userId: 'usr_1',
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.updateTimesheetIfStatus).not.toHaveBeenCalled()
  })

  it('refuses recall from a rejected timesheet', async () => {
    // ARRANGE
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(
      timesheetRow({ status: 'rejected' })
    )

    // ACT
    const result = await service.recallTimesheet('org_time_1', 'tsh_1', {
      userId: 'usr_1',
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.updateTimesheetIfStatus).not.toHaveBeenCalled()
  })

  it('refuses recall from an approved timesheet', async () => {
    // ARRANGE
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(
      timesheetRow({ status: 'approved' })
    )

    // ACT
    const result = await service.recallTimesheet('org_time_1', 'tsh_1', {
      userId: 'usr_1',
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.updateTimesheetIfStatus).not.toHaveBeenCalled()
  })

  it('reports transition-invalid when a concurrent approval wins the race', async () => {
    // ARRANGE — the sheet moved before the conditional write landed
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(
      timesheetRow({ status: 'submitted' })
    )
    timeRepo.updateTimesheetIfStatus.mockResolvedValueOnce(null)

    // ACT
    const result = await service.approveTimesheet('org_time_1', 'tsh_1', {
      decidedBy: 'usr_lead',
    })

    // ASSERT — loser 422s and writes no entries or events
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.setEntriesApprovalForTimesheet).not.toHaveBeenCalled()
    expect(timeRepo.createTimesheetEvent).not.toHaveBeenCalled()
  })

  it('reports transition-invalid when a concurrent submit wins the race', async () => {
    // ARRANGE
    timeRepo.retrieveTimesheet.mockResolvedValueOnce(timesheetRow())
    timeRepo.updateTimesheetIfStatus.mockResolvedValueOnce(null)

    // ACT
    const result = await service.submitTimesheet('org_time_1', 'tsh_1', {
      userId: 'usr_1',
    })

    // ASSERT
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/timesheet-transition-invalid')
    expect(timeRepo.setEntriesApprovalForTimesheet).not.toHaveBeenCalled()
    expect(timeRepo.createTimesheetEvent).not.toHaveBeenCalled()
  })
})

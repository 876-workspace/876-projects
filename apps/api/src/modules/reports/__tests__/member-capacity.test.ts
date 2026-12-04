import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  layoutsRepo,
  projectCustomFieldsRepo,
  tenantsRepo,
  projectsRepo,
  repository,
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
  timeRepo,
  financeRepo,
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
  repository: {
    listCapacities: vi.fn(),
    retrieveCapacity: vi.fn(),
    createCapacity: vi.fn(),
    updateCapacity: vi.fn(),
    softDeleteCapacity: vi.fn(),
    retrieveReportProject: vi.fn(),
    listReportTimeEntries: vi.fn(),
    listReportBudgets: vi.fn(),
    listReportRates: vi.fn(),
  },
  workStructureRepo: { seedPreset: vi.fn() },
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
  goalListRepo: { listOrganizationResults: vi.fn() },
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
    listGanttResults: vi.fn(),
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
    listCalendarResults: vi.fn(),
    listCalendarIssues: vi.fn(),
    listAssignedIssues: vi.fn(),
    retrieveIssueDueDate: vi.fn(),
    retrieveGoalTargetDate: vi.fn(),
    retrieveEventStart: vi.fn(),
  },
  timeRepo: {
    createTimeEntry: vi.fn(),
    listTimeEntries: vi.fn(),
    retrieveTimeEntry: vi.fn(),
    retrieveRunningEntry: vi.fn(),
    updateTimeEntry: vi.fn(),
    softDeleteTimeEntry: vi.fn(),
    startTimerAtomic: vi.fn(),
    listTimesheetEntries: vi.fn(),
    attachEntriesToTimesheet: vi.fn(),
    setEntriesApprovalForTimesheet: vi.fn(),
    listEntriesForSummary: vi.fn(),
    createTimesheet: vi.fn(),
    listTimesheets: vi.fn(),
    retrieveTimesheet: vi.fn(),
    updateTimesheet: vi.fn(),
    createTimesheetEvent: vi.fn(),
    listTimesheetEvents: vi.fn(),
  },
  financeRepo: {
    retrieveBilling: vi.fn(),
    upsertBilling: vi.fn(),
    listBudgets: vi.fn(),
    retrieveBudget: vi.fn(),
    createBudget: vi.fn(),
    updateBudget: vi.fn(),
    deleteBudget: vi.fn(),
    listRates: vi.fn(),
    retrieveRate: vi.fn(),
    createRate: vi.fn(),
    updateRate: vi.fn(),
    deleteRate: vi.fn(),
    listSummaryEntries: vi.fn(),
    listPeriodBillableEntries: vi.fn(),
    listPlannedIssues: vi.fn(),
    markEntriesBilled: vi.fn(),
  },
}))

vi.mock('../../tenants/tenants.repository.js', () => tenantsRepo)
vi.mock('../../projects/projects.repository.js', () => projectsRepo)
vi.mock(
  '../../work-structure/work-structure.repository.js',
  () => workStructureRepo
)
vi.mock(
  '../../work-structure/result-details.repository.js',
  () => goalDetailsRepo
)
vi.mock('../../work-structure/result-list.repository.js', () => goalListRepo)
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
vi.mock('../../time/time.repository.js', () => timeRepo)
vi.mock('../../finance/finance.repository.js', () => financeRepo)
vi.mock('../reports.repository.js', () => repository)

vi.mock('../../layouts/layouts.repository.js', () => layoutsRepo)
vi.mock(
  '../../custom-fields/project-custom-fields.repository.js',
  () => projectCustomFieldsRepo
)
const service = await import('../reports.service.js')

const NOW = 1788000000

const tenant = {
  id: 'prjten_rep_1',
  organizationId: 'org_rep_1',
  triageProjectId: 'prj_triage_rep',
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

function capacityRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cap_1',
    tenantId: tenant.id,
    userId: 'usr_1',
    minutesPerWeek: 2400,
    effectiveFrom: 1787800000n,
    effectiveTo: null,
    deletedAt: null,
    deletedBy: null,
    deletionReason: null,
    createdAt: 1787800000n,
    updatedAt: 1787800000n,
    ...overrides,
  }
}

beforeEach(() => {
  layoutsRepo.listLayouts.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFields.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValues.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValuesForProjects.mockResolvedValue(
    []
  )
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date(NOW * 1000))
  tenantsRepo.retrieveByOrganization.mockResolvedValue(tenant)
  repository.listCapacities.mockResolvedValue([])
  repository.retrieveCapacity.mockResolvedValue(null)
})

describe('member capacity', () => {
  it('creates capacity for a user', async () => {
    repository.listCapacities.mockResolvedValue([])
    repository.createCapacity.mockImplementation(
      async (params: Record<string, unknown>) => ({
        id: params.id,
        tenantId: params.tenantId,
        userId: params.userId,
        minutesPerWeek: params.minutesPerWeek,
        effectiveFrom: params.effectiveFrom,
        effectiveTo: params.effectiveTo ?? null,
        deletedAt: null,
        deletedBy: null,
        deletionReason: null,
        createdAt: params.createdAt,
        updatedAt: params.updatedAt,
      })
    )
    const result = await service.createCapacity('org_rep_1', {
      userId: 'usr_1',
      minutesPerWeek: 2400,
      effectiveFrom: 1787800000,
      effectiveTo: null,
    })
    expect(result.error).toBeNull()
    expect(result.data?.object).toBe('projects.member-capacity')
    expect(result.data?.userId).toBe('usr_1')
    expect(result.data?.minutesPerWeek).toBe(2400)
    expect(repository.createCapacity).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: tenant.id, userId: 'usr_1' })
    )
  })

  it('refuses an overlapping effective range for the same user', async () => {
    repository.listCapacities.mockResolvedValue([
      capacityRow({ effectiveFrom: 1787800000n, effectiveTo: null }),
    ])
    const result = await service.createCapacity('org_rep_1', {
      userId: 'usr_1',
      minutesPerWeek: 1200,
      effectiveFrom: 1787900000,
      effectiveTo: null,
    })
    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/capacity-overlap',
      message: 'This member already has capacity covering that period.',
      httpStatus: 409,
    })
    expect(repository.createCapacity).not.toHaveBeenCalled()
  })

  it('allows adjacent ranges that only touch at the boundary', async () => {
    repository.listCapacities.mockResolvedValue([
      capacityRow({
        effectiveFrom: 1787800000n,
        effectiveTo: BigInt(1787900000),
      }),
    ])
    repository.createCapacity.mockImplementation(
      async (params: Record<string, unknown>) => ({
        ...capacityRow(),
        ...params,
        effectiveTo: params.effectiveTo ?? null,
      })
    )
    const result = await service.createCapacity('org_rep_1', {
      userId: 'usr_1',
      minutesPerWeek: 1200,
      effectiveFrom: 1787900000,
      effectiveTo: null,
    })
    expect(result.error).toBeNull()
  })

  it('allows overlapping ranges for different users', async () => {
    repository.listCapacities.mockImplementation(
      async (_tenantId: string, filter: { userId?: string }) =>
        [
          capacityRow({
            userId: 'usr_2',
            effectiveFrom: 1787800000n,
            effectiveTo: null,
          }),
        ].filter((row) => !filter.userId || row.userId === filter.userId)
    )
    repository.createCapacity.mockImplementation(
      async (params: Record<string, unknown>) => ({
        ...capacityRow(),
        ...params,
        effectiveTo: params.effectiveTo ?? null,
      })
    )
    const result = await service.createCapacity('org_rep_1', {
      userId: 'usr_1',
      minutesPerWeek: 1200,
      effectiveFrom: 1787900000,
      effectiveTo: null,
    })
    expect(result.error).toBeNull()
    expect(repository.listCapacities).toHaveBeenCalledWith(tenant.id, {
      userId: 'usr_1',
    })
  })

  it('lists capacities while hiding soft-deleted rows', async () => {
    repository.listCapacities.mockResolvedValue([
      capacityRow(),
      capacityRow({ id: 'cap_gone', deletedAt: BigInt(NOW - 5) }),
    ])
    const result = await service.listCapacities('org_rep_1', {})
    expect(result.data?.map((row) => row.id)).toEqual(['cap_1'])
  })

  it('updates minutes for a capacity', async () => {
    repository.retrieveCapacity.mockResolvedValue(capacityRow())
    repository.listCapacities.mockResolvedValue([capacityRow()])
    repository.updateCapacity.mockImplementation(
      async (_id: string, params: Record<string, unknown>) => ({
        ...capacityRow(),
        ...params,
      })
    )
    const result = await service.updateCapacity('org_rep_1', 'cap_1', {
      minutesPerWeek: 1200,
    })
    expect(result.error).toBeNull()
    expect(result.data?.minutesPerWeek).toBe(1200)
  })

  it('refuses an update that overlaps a sibling range', async () => {
    repository.retrieveCapacity.mockResolvedValue(capacityRow())
    repository.listCapacities.mockResolvedValue([
      capacityRow(),
      capacityRow({
        id: 'cap_2',
        effectiveFrom: 1787900000n,
        effectiveTo: null,
      }),
    ])
    const result = await service.updateCapacity('org_rep_1', 'cap_1', {
      effectiveTo: 1787950000,
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/capacity-overlap')
    expect(repository.updateCapacity).not.toHaveBeenCalled()
  })

  it('rejects an update that inverts the effective range', async () => {
    repository.retrieveCapacity.mockResolvedValue(capacityRow())
    const result = await service.updateCapacity('org_rep_1', 'cap_1', {
      effectiveTo: 1787700000,
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(repository.updateCapacity).not.toHaveBeenCalled()
  })

  it('returns capacity-not-found when updating a missing row', async () => {
    repository.retrieveCapacity.mockResolvedValue(null)
    const result = await service.updateCapacity('org_rep_1', 'cap_missing', {
      minutesPerWeek: 1200,
    })
    expect(result.error).toEqual({
      code: 'projects/capacity-not-found',
      message: 'The member capacity could not be found.',
      httpStatus: 404,
    })
  })

  it('soft-deletes a capacity and returns a tombstone', async () => {
    repository.retrieveCapacity.mockResolvedValue(capacityRow())
    repository.softDeleteCapacity.mockResolvedValue(capacityRow())
    const result = await service.removeCapacity('org_rep_1', 'cap_1')
    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      object: 'projects.member-capacity',
      id: 'cap_1',
      deleted: true,
    })
    expect(repository.softDeleteCapacity).toHaveBeenCalledWith(
      'cap_1',
      expect.objectContaining({ deletedBy: null })
    )
  })

  it('returns capacity-not-found when deleting a missing row', async () => {
    repository.retrieveCapacity.mockResolvedValue(null)
    const result = await service.removeCapacity('org_rep_1', 'cap_missing')
    expect(result.error?.code).toBe('projects/capacity-not-found')
    expect(repository.softDeleteCapacity).not.toHaveBeenCalled()
  })

  it('scopes capacity reads to the resolved tenant', async () => {
    await service.listCapacities('org_rep_1', { userId: 'usr_1' })
    expect(repository.listCapacities).toHaveBeenCalledWith(tenant.id, {
      userId: 'usr_1',
    })
  })
})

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
vi.mock('../../time/time.repository.js', () => timeRepo)
vi.mock('../finance.repository.js', () => financeRepo)
vi.mock('@876/billing/service', () => ({
  create876BillingServiceClient: vi.fn(),
}))

vi.mock('../../layouts/layouts.repository.js', () => layoutsRepo)
vi.mock(
  '../../custom-fields/project-custom-fields.repository.js',
  () => projectCustomFieldsRepo
)
const { create876BillingServiceClient } = await import('@876/billing/service')
const { createFinanceRouter } = await import('../finance.routes.js')
const { buildInvoiceIdempotencyKey } =
  await import('../finance.calculations.js')

const tenant = {
  id: 'prjten_fin_1',
  organizationId: 'org_fin_1',
  triageProjectId: 'prj_triage_fin',
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

const project = {
  id: 'prj_fin_1',
  tenantId: tenant.id,
  name: 'Finance Project',
  key: 'FIN',
  slug: 'finance-project',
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
const billingFactory = vi.mocked(create876BillingServiceClient)
let invoicesCreate: ReturnType<typeof vi.fn>

function billingRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'prjbil_1',
    tenantId: tenant.id,
    projectId: project.id,
    billingMethod: 'time-and-materials',
    currency: 'USD',
    billingCustomerId: 'cus_1',
    fixedFeeAmount: null,
    createdAt: BigInt(T0),
    updatedAt: BigInt(T0),
    ...overrides,
  }
}

function budgetRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'bdg_1',
    tenantId: tenant.id,
    projectId: project.id,
    scope: 'project',
    milestoneId: null,
    userId: null,
    amountMinor: 10000,
    hours: null,
    thresholdPercent: 80,
    periodStart: null,
    periodEnd: null,
    createdAt: BigInt(T0),
    updatedAt: BigInt(T0),
    ...overrides,
  }
}

function rateRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'rte_1',
    tenantId: tenant.id,
    projectId: project.id,
    userId: null,
    scope: 'project',
    billRateMinor: 6000,
    costRateMinor: 3000,
    currency: 'USD',
    effectiveFrom: null,
    effectiveTo: null,
    createdAt: BigInt(T0),
    updatedAt: BigInt(T0),
    ...overrides,
  }
}

function entryRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tme_1',
    tenantId: tenant.id,
    projectId: project.id,
    milestoneId: null,
    userId: 'usr_1',
    startedAt: BigInt(T0),
    durationMinutes: 60,
    billable: true,
    approvalStatus: 'approved',
    billedInvoiceId: null,
    ...overrides,
  }
}

async function requestJson(
  path: string,
  method: string,
  body?: unknown,
  headers: Record<string, string> = {}
) {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId', createFinanceRouter())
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
        'x-876-service-token': 'scoped-test-token',
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

function org(path: string) {
  return `/v1/organizations/org_fin_1${path}`
}

function projectPath(suffix: string) {
  return org(`/projects/${project.id}${suffix}`)
}

beforeEach(() => {
  layoutsRepo.listLayouts.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFields.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValues.mockResolvedValue([])
  projectCustomFieldsRepo.listProjectCustomFieldValuesForProjects.mockResolvedValue(
    []
  )
  vi.clearAllMocks()
  process.env.BILLING_API_URL = 'http://billing.test'
  tenantsRepo.retrieveByOrganization.mockResolvedValue(tenant)
  projectsRepo.retrieve.mockResolvedValue(project)
  projectsRepo.retrieveByKey.mockResolvedValue(null)
  invoicesCreate = vi.fn()
  billingFactory.mockReturnValue({
    invoices: { create: invoicesCreate },
  } as unknown as ReturnType<typeof billingFactory>)
  financeRepo.retrieveBilling.mockResolvedValue(null)
  financeRepo.upsertBilling.mockImplementation(
    async (params: Record<string, unknown>) => billingRow({ ...params })
  )
  financeRepo.listBudgets.mockResolvedValue([])
  financeRepo.retrieveBudget.mockResolvedValue(null)
  financeRepo.createBudget.mockImplementation(
    async (params: Record<string, unknown>) => budgetRow({ ...params })
  )
  financeRepo.updateBudget.mockImplementation(
    async (id: string, patch: Record<string, unknown>) =>
      budgetRow({ id, ...patch })
  )
  financeRepo.deleteBudget.mockResolvedValue(undefined)
  financeRepo.listRates.mockResolvedValue([])
  financeRepo.retrieveRate.mockResolvedValue(null)
  financeRepo.createRate.mockImplementation(
    async (params: Record<string, unknown>) => rateRow({ ...params })
  )
  financeRepo.updateRate.mockImplementation(
    async (id: string, patch: Record<string, unknown>) =>
      rateRow({ id, ...patch })
  )
  financeRepo.deleteRate.mockResolvedValue(undefined)
  financeRepo.listSummaryEntries.mockResolvedValue([])
  financeRepo.listPeriodBillableEntries.mockResolvedValue([])
  financeRepo.listPlannedIssues.mockResolvedValue([])
  financeRepo.markEntriesBilled.mockResolvedValue(2)
  invoicesCreate.mockResolvedValue({
    data: { id: 'inv_1' },
    error: null,
  })
})

describe('audit: invoice double-billing guards', () => {
  const period = { from: T0 - 100, to: T0 + 10000 }

  function approvedFixtures() {
    financeRepo.retrieveBilling.mockResolvedValue(billingRow())
    financeRepo.listRates.mockResolvedValue([rateRow()])
    financeRepo.listPeriodBillableEntries.mockResolvedValue([
      entryRow({ id: 'tme_a', durationMinutes: 60, billedInvoiceId: null }),
      entryRow({ id: 'tme_b', durationMinutes: 30, billedInvoiceId: null }),
    ])
  }

  it('excludes zero-duration entries from the invoice', async () => {
    // ARRANGE — legacy zero-minute entry alongside billable work
    financeRepo.retrieveBilling.mockResolvedValue(billingRow())
    financeRepo.listRates.mockResolvedValue([rateRow()])
    financeRepo.listPeriodBillableEntries.mockResolvedValue([
      entryRow({ id: 'tme_zero', durationMinutes: 0, billedInvoiceId: null }),
      entryRow({ id: 'tme_a', durationMinutes: 60, billedInvoiceId: null }),
    ])
    financeRepo.markEntriesBilled.mockResolvedValueOnce(1)

    // ACT
    const result = await requestJson(
      projectPath('/invoice-drafts'),
      'POST',
      period
    )

    // ASSERT — zero entry neither billed nor priced into the total
    expect(result.status).toBe(201)
    expect(result.body.data.billedEntryIds).toEqual(['tme_a'])
    expect(result.body.data.billedCount).toBe(1)
    expect(result.body.data.billedAmountMinor).toBe(6000)
    expect(financeRepo.markEntriesBilled).toHaveBeenCalledWith(
      tenant.id,
      ['tme_a'],
      'inv_1',
      expect.anything()
    )
  })

  it('returns 409 when the billed-mark count does not match the draft', async () => {
    // ARRANGE — a concurrent draft billed one entry first
    approvedFixtures()
    financeRepo.markEntriesBilled.mockResolvedValueOnce(1)

    // ACT
    const result = await requestJson(
      projectPath('/invoice-drafts'),
      'POST',
      period
    )

    // ASSERT — partial mark surfaces as already-billed, not success
    expect(result.status).toBe(409)
    expect(result.body.error.code).toBe('projects/entries-already-billed')
    expect(result.body.data).toBeNull()
  })

  it('returns 409 when entries sit under two different invoices', async () => {
    // ARRANGE — split billing from an earlier partial run
    financeRepo.retrieveBilling.mockResolvedValue(billingRow())
    financeRepo.listRates.mockResolvedValue([rateRow()])
    financeRepo.listPeriodBillableEntries.mockResolvedValue([
      entryRow({ id: 'tme_a', billedInvoiceId: 'inv_1' }),
      entryRow({ id: 'tme_b', billedInvoiceId: 'inv_2' }),
    ])

    // ACT
    const result = await requestJson(
      projectPath('/invoice-drafts'),
      'POST',
      period
    )

    // ASSERT — no new invoice, no marks
    expect(result.status).toBe(409)
    expect(result.body.error.code).toBe('projects/entries-already-billed')
    expect(invoicesCreate).not.toHaveBeenCalled()
    expect(financeRepo.markEntriesBilled).not.toHaveBeenCalled()
  })

  it('keeps the idempotency key stable regardless of entry order', async () => {
    // ARRANGE — same entry set twice, reversed row order
    approvedFixtures()

    // ACT — first draft in listed order
    const first = await requestJson(
      projectPath('/invoice-drafts'),
      'POST',
      period
    )
    const firstKey = invoicesCreate.mock.calls[0][2].idempotencyKey

    // AFTER-ARRANGE — reverse the repository row order and draft again
    financeRepo.listPeriodBillableEntries.mockResolvedValue([
      entryRow({ id: 'tme_b', durationMinutes: 30, billedInvoiceId: null }),
      entryRow({ id: 'tme_a', durationMinutes: 60, billedInvoiceId: null }),
    ])
    const second = await requestJson(
      projectPath('/invoice-drafts'),
      'POST',
      period
    )
    const secondKey = invoicesCreate.mock.calls[1][2].idempotencyKey

    // ASSERT — identical keys, so Billing deduplicates the retry
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(secondKey).toBe(firstKey)
    expect(firstKey).toBe(
      buildInvoiceIdempotencyKey(
        tenant.id,
        project.id,
        period.from,
        period.to,
        ['tme_a', 'tme_b']
      )
    )
  })

  it('prices the invoice as an exact integer sum of per-entry amounts', async () => {
    // ARRANGE — two 1-minute entries at 6000 minor/hour
    financeRepo.retrieveBilling.mockResolvedValue(billingRow())
    financeRepo.listRates.mockResolvedValue([rateRow()])
    financeRepo.listPeriodBillableEntries.mockResolvedValue([
      entryRow({ id: 'tme_one', durationMinutes: 1, billedInvoiceId: null }),
      entryRow({ id: 'tme_two', durationMinutes: 1, billedInvoiceId: null }),
    ])

    // ACT
    const result = await requestJson(
      projectPath('/invoice-drafts'),
      'POST',
      period
    )

    // ASSERT — floor((1*6000+30)/60)=100 each; integers only, no floats
    expect(result.status).toBe(201)
    expect(result.body.data.billedAmountMinor).toBe(200)
    expect(Number.isInteger(result.body.data.billedAmountMinor)).toBe(true)
    const lines = invoicesCreate.mock.calls[0][1].lines as Array<{
      unitAmount: number
    }>
    expect(lines.map((line) => line.unitAmount)).toEqual([100, 100])
  })

  it('never invoices non-billable entries even when rates exist', async () => {
    // ARRANGE
    financeRepo.retrieveBilling.mockResolvedValue(billingRow())
    financeRepo.listRates.mockResolvedValue([rateRow()])
    financeRepo.listPeriodBillableEntries.mockResolvedValue([
      entryRow({ id: 'tme_nb', billable: false, billedInvoiceId: null }),
    ])

    // ACT
    const result = await requestJson(
      projectPath('/invoice-drafts'),
      'POST',
      period
    )

    // ASSERT — nothing qualifiable
    expect(result.status).toBe(422)
    expect(result.body.error.code).toBe('projects/nothing-to-invoice')
    expect(invoicesCreate).not.toHaveBeenCalled()
  })
})

describe('audit: finance tenant isolation', () => {
  it('returns 404 when updating a budget from another tenant', async () => {
    // ARRANGE — row lives in a foreign tenant
    financeRepo.retrieveBudget.mockResolvedValueOnce(
      budgetRow({ tenantId: 'prjten_other', projectId: 'prj_other' })
    )

    // ACT
    const result = await requestJson(projectPath('/budgets/bdg_1'), 'PATCH', {
      thresholdPercent: 90,
    })

    // ASSERT — scoped out before any write
    expect(result.status).toBe(404)
    expect(result.body.error.code).toBe('projects/budget-not-found')
    expect(financeRepo.updateBudget).not.toHaveBeenCalled()
  })

  it('returns 404 when the updated budget row belongs to another tenant', async () => {
    // ARRANGE — retrieve passes but the write returns a foreign row
    financeRepo.retrieveBudget.mockResolvedValueOnce(budgetRow())
    financeRepo.updateBudget.mockResolvedValueOnce(
      budgetRow({ tenantId: 'prjten_other' })
    )

    // ACT
    const result = await requestJson(projectPath('/budgets/bdg_1'), 'PATCH', {
      thresholdPercent: 90,
    })

    // ASSERT — foreign row never leaks
    expect(result.status).toBe(404)
    expect(result.body.error.code).toBe('projects/budget-not-found')
  })

  it('returns 404 when retrieving a budget from another tenant', async () => {
    // ARRANGE
    financeRepo.retrieveBudget.mockResolvedValueOnce(
      budgetRow({ tenantId: 'prjten_other', projectId: 'prj_other' })
    )

    // ACT
    const result = await requestJson(projectPath('/budgets/bdg_1'), 'GET')

    // ASSERT
    expect(result.status).toBe(404)
    expect(result.body.error.code).toBe('projects/budget-not-found')
  })

  it('returns 404 when updating a rate from another tenant', async () => {
    // ARRANGE
    financeRepo.retrieveRate.mockResolvedValueOnce(
      rateRow({ tenantId: 'prjten_other', projectId: 'prj_other' })
    )

    // ACT
    const result = await requestJson(projectPath('/rates/rte_1'), 'PATCH', {
      billRateMinor: 7000,
    })

    // ASSERT
    expect(result.status).toBe(404)
    expect(result.body.error.code).toBe('projects/rate-not-found')
    expect(financeRepo.updateRate).not.toHaveBeenCalled()
  })

  it('returns 404 when retrieving a rate from another tenant', async () => {
    // ARRANGE
    financeRepo.retrieveRate.mockResolvedValueOnce(
      rateRow({ tenantId: 'prjten_other', projectId: 'prj_other' })
    )

    // ACT
    const result = await requestJson(projectPath('/rates/rte_1'), 'GET')

    // ASSERT
    expect(result.status).toBe(404)
    expect(result.body.error.code).toBe('projects/rate-not-found')
  })
})

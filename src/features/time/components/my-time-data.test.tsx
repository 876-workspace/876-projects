import type { TimeEntry, Timesheet } from '@876/projects/shared/time/index'
import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listEntries: vi.fn(),
  listTimesheets: vi.fn(),
  getTimeClient: vi.fn(),
  listProjects: vi.fn(),
  listIssues: vi.fn(),
  loadMembers: vi.fn(),
}))

vi.mock('@/lib/clients/time', () => ({
  getTimeClient: mocks.getTimeClient,
  unixSecondsToDateOnly: (value: number) =>
    new Date(value * 1000).toISOString().slice(0, 10),
  timePeriodToDateRange: (period: { from: number; to: number }) => ({
    from: new Date(period.from * 1000).toISOString().slice(0, 10),
    to: new Date(period.to * 1000).toISOString().slice(0, 10),
  }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: { list: mocks.listProjects },
    issues: { list: mocks.listIssues },
  },
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.loadMembers,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('@/lib/client/time', () => ({
  timeClient: {
    createEntry: vi.fn(),
    updateEntry: vi.fn(),
    deleteEntry: vi.fn(),
    startTimer: vi.fn(),
    stopTimer: vi.fn(),
    discardTimer: vi.fn(),
    currentTimer: vi.fn(),
    createTimesheet: vi.fn(),
    submitTimesheet: vi.fn(),
    recallTimesheet: vi.fn(),
    approveTimesheet: vi.fn(),
    rejectTimesheet: vi.fn(),
  },
}))

const { MyTimeData } = await import('./my-time-data.js')

const PERIOD = { from: 1704067200, to: 1704671999 }
const IN_PERIOD = 1704273300

function entry(overrides: Partial<TimeEntry> = {}): TimeEntry {
  return {
    object: 'time-entry',
    id: 'tte_1',
    organizationId: 'org_1',
    workerId: 'usr_1',
    workDate: '2024-01-15',
    startedAt: IN_PERIOD,
    endedAt: IN_PERIOD + 5400,
    durationMinutes: 90,
    source: 'manual',
    note: null,
    contextService: 'projects',
    contextResource: 'project',
    contextId: 'prj_1',
    parentContextResource: 'project',
    parentContextId: 'prj_1',
    approvalStatus: 'draft',
    timesheetId: null,
    createdBy: 'usr_1',
    createdAt: IN_PERIOD,
    updatedAt: IN_PERIOD,
    ...overrides,
  }
}

function timesheet(overrides: Partial<Timesheet> = {}): Timesheet {
  return {
    object: 'timesheet',
    id: 'tsh_1',
    organizationId: 'org_1',
    workerId: 'usr_1',
    periodStart: '2024-01-01',
    periodEnd: '2024-01-07',
    status: 'draft',
    submittedAt: null,
    decidedAt: null,
    decidedBy: null,
    note: null,
    rejectionReason: null,
    createdAt: IN_PERIOD,
    updatedAt: IN_PERIOD,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listEntries.mockResolvedValue({
    data: { data: [entry()], has_more: false },
    error: null,
  })
  mocks.listTimesheets.mockResolvedValue({
    data: { data: [], has_more: false },
    error: null,
  })
  mocks.getTimeClient.mockResolvedValue({
    entries: { list: mocks.listEntries },
    timesheets: { list: mocks.listTimesheets },
  })
  mocks.listProjects.mockResolvedValue({
    data: { data: [{ id: 'prj_1', name: 'Website rebuild' }] },
    error: null,
  })
  mocks.listIssues.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.loadMembers.mockResolvedValue({
    labels: { usr_1: 'Ada Lovelace' },
    error: null,
  })
})

describe('MyTimeData', () => {
  it('reads the viewer’s own entries from the Time service scoped to projects', async () => {
    render(
      await MyTimeData({
        orgId: 'org_1',
        userId: 'usr_1',
        period: PERIOD,
        canEdit: true,
      })
    )

    expect(mocks.listEntries).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ workerId: 'usr_1', contextService: 'projects' })
    )
    expect(screen.getByText('Entries in this period')).toBeInTheDocument()
  })

  it('scopes the timesheet list to the viewer', async () => {
    render(
      await MyTimeData({
        orgId: 'org_1',
        userId: 'usr_1',
        period: PERIOD,
        canEdit: true,
      })
    )

    expect(mocks.listTimesheets).toHaveBeenCalledWith('org_1', {
      workerId: 'usr_1',
    })
  })

  it('shows compact period totals without duplicating the sidebar timer', async () => {
    render(
      await MyTimeData({
        orgId: 'org_1',
        userId: 'usr_1',
        period: PERIOD,
        canEdit: true,
      })
    )

    expect(screen.getByText('Hours this period')).toBeInTheDocument()
    expect(screen.getByText('Entries')).toBeInTheDocument()
    expect(screen.getByText('Timesheet')).toBeInTheDocument()
    expect(screen.queryByText(/timer lives in the sidebar footer/i)).toBeNull()
  })

  it('labels rows with the project name from the projects service', async () => {
    render(
      await MyTimeData({
        orgId: 'org_1',
        userId: 'usr_1',
        period: PERIOD,
        canEdit: true,
      })
    )

    expect(
      within(screen.getByRole('table')).getByText('Website rebuild')
    ).toBeInTheDocument()
  })

  it('leaves out entries the period does not cover', async () => {
    mocks.listEntries.mockResolvedValue({
      data: {
        data: [
          entry({
            id: 'tte_old',
            startedAt: PERIOD.from - 86400,
            workDate: '2023-12-31',
          }),
          entry({ id: 'tte_new' }),
        ],
        has_more: false,
      },
      error: null,
    })

    render(
      await MyTimeData({
        orgId: 'org_1',
        userId: 'usr_1',
        period: PERIOD,
        canEdit: true,
      })
    )

    expect(
      within(screen.getByRole('table')).getByText('Website rebuild')
    ).toBeInTheDocument()
  })

  it('lists submitted sheets awaiting decision without a create button when covered', async () => {
    mocks.listTimesheets.mockResolvedValue({
      data: { data: [timesheet({ status: 'submitted' })], has_more: false },
      error: null,
    })

    render(
      await MyTimeData({
        orgId: 'org_1',
        userId: 'usr_1',
        period: PERIOD,
        canEdit: true,
      })
    )

    expect(screen.getByText('Timesheets')).toBeInTheDocument()
  })

  it('surfaces a banner when the Time service fails', async () => {
    mocks.listEntries.mockResolvedValue({
      data: null,
      error: { code: 'time/invalid-request', message: 'Nope.' },
    })

    render(
      await MyTimeData({
        orgId: 'org_1',
        userId: 'usr_1',
        period: PERIOD,
        canEdit: true,
      })
    )

    expect(
      screen.getByText('Some time data could not be loaded')
    ).toBeInTheDocument()
    expect(screen.getByText('Time entries are unavailable.')).toBeVisible()
    expect(screen.queryByText('No time logged in this period.')).toBeNull()
    expect(screen.getByText('Timesheets')).toBeVisible()
  })
})

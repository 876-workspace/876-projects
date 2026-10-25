import type { TimeEntry, Timesheet } from '@876/projects/shared/time/index'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listEntries: vi.fn(),
  listTimesheets: vi.fn(),
  getTimeClient: vi.fn(),
  listProjects: vi.fn(),
  loadMembers: vi.fn(),
}))

vi.mock('@/lib/clients/time', () => ({
  getTimeClient: mocks.getTimeClient,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: { list: mocks.listProjects },
  },
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.loadMembers,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))
vi.mock('@/lib/client/time', () => ({
  timeClient: {
    submitTimesheet: vi.fn(),
    recallTimesheet: vi.fn(),
    approveTimesheet: vi.fn(),
    rejectTimesheet: vi.fn(),
  },
}))

const { TimesheetApprovalsData } = await import('./approvals-data.js')

const SUBMITTED_AT = 1704273300

function timesheet(overrides: Partial<Timesheet> = {}): Timesheet {
  return {
    object: 'timesheet',
    id: 'tsh_1',
    organizationId: 'org_1',
    workerId: 'usr_1',
    periodStart: '2024-01-01',
    periodEnd: '2024-01-07',
    status: 'submitted',
    submittedAt: SUBMITTED_AT,
    decidedAt: null,
    decidedBy: null,
    note: null,
    rejectionReason: null,
    createdAt: SUBMITTED_AT,
    updatedAt: SUBMITTED_AT,
    ...overrides,
  }
}

function entry(overrides: Partial<TimeEntry> = {}): TimeEntry {
  return {
    object: 'time-entry',
    id: 'tte_1',
    organizationId: 'org_1',
    workerId: 'usr_1',
    workDate: '2024-01-15',
    startedAt: SUBMITTED_AT,
    endedAt: SUBMITTED_AT + 5400,
    durationMinutes: 90,
    source: 'manual',
    note: null,
    contextService: 'projects',
    contextResource: 'project',
    contextId: 'prj_1',
    parentContextResource: 'project',
    parentContextId: 'prj_1',
    approvalStatus: 'submitted',
    timesheetId: 'tsh_1',
    createdBy: 'usr_1',
    createdAt: SUBMITTED_AT,
    updatedAt: SUBMITTED_AT,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listTimesheets.mockResolvedValue({
    data: { data: [timesheet()], has_more: false },
    error: null,
  })
  mocks.listEntries.mockResolvedValue({
    data: { data: [entry()], has_more: false },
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
  mocks.loadMembers.mockResolvedValue({
    labels: { usr_1: 'Ada Lovelace', usr_manager: 'Grace Hopper' },
    error: null,
  })
})

describe('TimesheetApprovalsData', () => {
  it('asks the Time service for submitted sheets and submitted projects entries', async () => {
    render(
      await TimesheetApprovalsData({ orgId: 'org_1', userId: 'usr_manager' })
    )

    expect(mocks.listTimesheets).toHaveBeenCalledWith('org_1', {
      status: 'submitted',
    })
    expect(mocks.listEntries).toHaveBeenCalledWith('org_1', {
      approvalStatus: 'submitted',
      contextService: 'projects',
    })
  })

  it('shows the submitter and offers Approve & lock with a reject path', async () => {
    render(
      await TimesheetApprovalsData({ orgId: 'org_1', userId: 'usr_manager' })
    )

    expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Approve & lock' })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument()
  })

  it('offers no decision on the approver’s own sheet', async () => {
    render(await TimesheetApprovalsData({ orgId: 'org_1', userId: 'usr_1' }))

    expect(
      screen.queryByRole('button', { name: 'Approve & lock' })
    ).toBeNull()
    expect(screen.getByRole('button', { name: 'Recall' })).toBeInTheDocument()
  })

  it('opens the reject reason field before rejecting', async () => {
    const { default: userEvent } = await import('@testing-library/user-event')

    render(
      await TimesheetApprovalsData({ orgId: 'org_1', userId: 'usr_manager' })
    )

    await userEvent.click(screen.getByRole('button', { name: 'Reject' }))

    expect(
      screen.getByLabelText('Rejection reason')
    ).toBeInTheDocument()
  })

  it('says so when nothing is waiting', async () => {
    mocks.listTimesheets.mockResolvedValue({
      data: { data: [], has_more: false },
      error: null,
    })

    render(
      await TimesheetApprovalsData({ orgId: 'org_1', userId: 'usr_manager' })
    )

    expect(
      screen.getByText('No timesheets are waiting for approval.')
    ).toBeInTheDocument()
  })

  it('reports a failed read without dropping the shell', async () => {
    mocks.listEntries.mockResolvedValue({
      data: null,
      error: {
        code: 'time/invalid-request',
        message: 'The entries could not be loaded.',
      },
    })

    render(
      await TimesheetApprovalsData({ orgId: 'org_1', userId: 'usr_manager' })
    )

    expect(
      screen.getByText('Some timesheet data could not be loaded')
    ).toBeInTheDocument()
  })
})

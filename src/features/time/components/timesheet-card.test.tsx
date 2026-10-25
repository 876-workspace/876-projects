import type { Timesheet } from '@876/projects/shared/time/index'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  submitTimesheet: vi.fn(),
  recallTimesheet: vi.fn(),
  approveTimesheet: vi.fn(),
  rejectTimesheet: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/lib/client/time', () => ({
  timeClient: {
    submitTimesheet: mocks.submitTimesheet,
    recallTimesheet: mocks.recallTimesheet,
    approveTimesheet: mocks.approveTimesheet,
    rejectTimesheet: mocks.rejectTimesheet,
  },
}))

const { TimesheetCard } = await import('./timesheet-card.js')
import type { TimesheetSummaryEntry } from './time-summary-rows.js'

function timesheet(overrides: Partial<Timesheet> = {}): Timesheet {
  return {
    object: 'timesheet',
    id: 'tsh_1',
    organizationId: 'org_1',
    workerId: 'usr_1',
    periodStart: '2024-01-01',
    periodEnd: '2024-01-07',
    status: 'submitted',
    submittedAt: 1704700000,
    decidedAt: null,
    decidedBy: null,
    note: null,
    rejectionReason: null,
    createdAt: 1704273300,
    updatedAt: 1704273300,
    ...overrides,
  }
}

const ENTRIES: TimesheetSummaryEntry[] = [
  {
    id: 'tte_1',
    startedAt: 1704273300,
    durationMinutes: 90,
    projectId: 'prj_1',
    projectName: 'Website rebuild',
  },
]

const ok = (data: unknown) => ({ data, error: null })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.submitTimesheet.mockResolvedValue(ok(timesheet({ status: 'submitted' })))
  mocks.recallTimesheet.mockResolvedValue(ok(timesheet({ status: 'draft' })))
  mocks.approveTimesheet.mockResolvedValue(ok(timesheet({ status: 'approved' })))
  mocks.rejectTimesheet.mockResolvedValue(ok(timesheet({ status: 'rejected' })))
})

describe('TimesheetCard', () => {
  it('shows the period, project context, and approval status', () => {
    render(
      <TimesheetCard
        timesheet={timesheet()}
        entries={ENTRIES}
        isOwner={false}
        canApprove
        submittedBy="Ada Lovelace"
      />
    )

    expect(screen.getByText(/2024-01-01/)).toBeInTheDocument()
    expect(screen.getByText('Website rebuild')).toBeInTheDocument()
    expect(screen.getByText(/Ada Lovelace/)).toBeInTheDocument()
  })

  it('lets the owner submit a draft', async () => {
    render(
      <TimesheetCard
        timesheet={timesheet({ status: 'draft' })}
        entries={ENTRIES}
        isOwner
        canApprove={false}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Submit' }))

    expect(mocks.submitTimesheet).toHaveBeenCalledWith('tsh_1')
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('lets the owner recall a submitted sheet', async () => {
    render(
      <TimesheetCard
        timesheet={timesheet()}
        entries={ENTRIES}
        isOwner
        canApprove={false}
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Recall' }))

    expect(mocks.recallTimesheet).toHaveBeenCalledWith('tsh_1')
  })

  it('lets a reviewer approve and lock someone else’s sheet', async () => {
    render(
      <TimesheetCard
        timesheet={timesheet()}
        entries={ENTRIES}
        isOwner={false}
        canApprove
      />
    )

    await userEvent.click(
      screen.getByRole('button', { name: 'Approve & lock' })
    )

    expect(mocks.approveTimesheet).toHaveBeenCalledWith('tsh_1')
  })

  it('withholds the decision from the sheet owner', () => {
    render(
      <TimesheetCard
        timesheet={timesheet()}
        entries={ENTRIES}
        isOwner
        canApprove
      />
    )

    expect(
      screen.queryByRole('button', { name: 'Approve & lock' })
    ).toBeNull()
    expect(screen.getByRole('button', { name: 'Recall' })).toBeInTheDocument()
  })

  it('asks for a reason before rejecting', async () => {
    render(
      <TimesheetCard
        timesheet={timesheet()}
        entries={ENTRIES}
        isOwner={false}
        canApprove
      />
    )

    await userEvent.click(screen.getByRole('button', { name: 'Reject' }))

    const input = screen.getByLabelText('Rejection reason')
    await userEvent.type(input, 'Wrong project')
    await userEvent.click(screen.getByRole('button', { name: 'Reject' }))

    expect(mocks.rejectTimesheet).toHaveBeenCalledWith('tsh_1', 'Wrong project')
  })

  it('reports a decision the Time service refuses', async () => {
    mocks.approveTimesheet.mockResolvedValue({
      data: null,
      error: { code: 'time/invalid-transition', message: 'Too late.' },
    })

    render(
      <TimesheetCard
        timesheet={timesheet()}
        entries={ENTRIES}
        isOwner={false}
        canApprove
      />
    )

    await userEvent.click(
      screen.getByRole('button', { name: 'Approve & lock' })
    )

    expect(
      screen.getByText('The timesheet was not updated')
    ).toBeInTheDocument()
  })
})

import type { Timesheet } from '@876/projects/shared/time/index'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  submitTimesheet: vi.fn(),
  recallTimesheet: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/lib/client/time', () => ({
  timeClient: {
    submitTimesheet: mocks.submitTimesheet,
    recallTimesheet: mocks.recallTimesheet,
  },
}))

const { TimesheetCard } = await import('./timesheet-card.js')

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

const ok = (data: unknown) => ({ data, error: null })

const show = (overrides: Partial<Timesheet>, canEdit = true) =>
  render(
    <TimesheetCard
      timesheet={timesheet(overrides)}
      period="Jan 1 – Jan 7"
      canEdit={canEdit}
    />
  )

beforeEach(() => vi.clearAllMocks())

describe('TimesheetCard', () => {
  it.each([
    ['draft', 'Submit', mocks.submitTimesheet],
    ['submitted', 'Recall', mocks.recallTimesheet],
    ['rejected', 'Resubmit', mocks.submitTimesheet],
  ] as const)('offers the next step of a %s sheet', async (status, name, run) => {
    run.mockResolvedValue(ok({}))
    show({ status })
    await userEvent.click(screen.getByRole('button', { name }))
    expect(run).toHaveBeenCalledWith('tsh_1')
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('offers nothing on an approved sheet, or to people who may only look', () => {
    show({ status: 'approved' })
    show({ status: 'draft' }, false)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says why a sheet came back and why a step failed', async () => {
    mocks.submitTimesheet.mockResolvedValue({
      data: null,
      error: { code: 'time/invalid-transition', message: 'Too late.' },
    })
    show({ status: 'rejected', rejectionReason: 'Wrong project' })
    expect(screen.getByText(/Wrong project/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Resubmit' }))
    expect(screen.getByText('Too late.')).toBeInTheDocument()
    expect(mocks.refresh).not.toHaveBeenCalled()
  })
})

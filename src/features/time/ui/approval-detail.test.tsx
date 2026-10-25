import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'

import { ApprovalDetail } from './approval-detail.js'
import type { TimeEntryRow } from './shared.js'

function entry(): TimeEntryRow {
  return {
    object: 'time-entry',
    id: 'te_1',
    organizationId: 'org_1',
    workerId: 'w_1',
    workDate: '2026-09-14',
    startedAt: null,
    endedAt: null,
    durationMinutes: 150,
    source: 'manual',
    note: null,
    contextService: null,
    contextResource: null,
    contextId: null,
    parentContextResource: null,
    parentContextId: null,
    approvalStatus: 'submitted',
    timesheetId: null,
    createdBy: 'u_1',
    createdAt: 1,
    updatedAt: 1,
    contextLabel: 'Acme website',
    workerLabel: 'Ada',
  }
}

function detailProps() {
  return {
    workerName: 'Ada',
    periodLabel: 'Week of Sep 14',
    totalMinutes: 150,
    minutesByDay: [{ date: '2026-09-14', minutes: 150 }],
    entries: [entry()],
    entriesHref: '/time/entries',
    onApprove: vi.fn(),
    onReject: vi.fn(),
  }
}

describe('ApprovalDetail', () => {
  it('renders the worker header with totals', () => {
    render(<ApprovalDetail {...detailProps()} />)

    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText('Week of Sep 14 · 2:30')).toBeInTheDocument()
  })

  it('lists per-day hours and entries', () => {
    render(<ApprovalDetail {...detailProps()} />)

    expect(screen.getByText('2026-09-14')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Acme website' })).toHaveAttribute(
      'href',
      '/time/entries/te_1'
    )
  })

  it('approves and locks through the host callback', async () => {
    const user = userEvent.setup()
    const props = detailProps()
    render(<ApprovalDetail {...props} />)

    await user.click(screen.getByRole('button', { name: 'Approve & lock' }))

    expect(props.onApprove).toHaveBeenCalledTimes(1)
  })

  it('requires a reason to reject', async () => {
    const user = userEvent.setup()
    const props = detailProps()
    render(<ApprovalDetail {...props} />)

    await user.click(screen.getByRole('button', { name: 'Reject' }))
    const dialogButtons = screen.getAllByRole('button', { name: 'Reject' })
    await user.click(dialogButtons[dialogButtons.length - 1])

    expect(screen.getByRole('alert')).toHaveTextContent(
      'A reason is required to reject.'
    )
    expect(props.onReject).not.toHaveBeenCalled()
  })

  it('rejects with the entered reason', async () => {
    const user = userEvent.setup()
    const props = detailProps()
    render(<ApprovalDetail {...props} />)

    await user.click(screen.getByRole('button', { name: 'Reject' }))
    await user.type(screen.getByLabelText('Rejection reason'), 'Missing Friday')
    const dialogButtons = screen.getAllByRole('button', { name: 'Reject' })
    await user.click(dialogButtons[dialogButtons.length - 1])

    expect(props.onReject).toHaveBeenCalledWith('Missing Friday')
  })

  it('renders an empty entries state', () => {
    render(<ApprovalDetail {...detailProps()} entries={[]} />)

    expect(screen.getByText('No entries in this period.')).toBeInTheDocument()
  })
})

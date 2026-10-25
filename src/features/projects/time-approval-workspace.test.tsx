import '@testing-library/jest-dom/vitest'
import type { TimeEntry } from '@876/projects/shared/time/index'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { TimeApprovalWorkspace } from './time-approval-workspace.js'

function approvalRow(): TimeEntry & { contextLabel: string; workerLabel: string } {
  return {
    object: 'time-entry',
    id: 'tte_1',
    organizationId: 'org_1',
    workerId: 'usr_1',
    workDate: '2026-09-01',
    startedAt: 1788400000,
    endedAt: 1788403600,
    durationMinutes: 60,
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
    createdAt: 1788400000,
    updatedAt: 1788400000,
    contextLabel: 'Website rebuild',
    workerLabel: 'Ada Lovelace',
  }
}

const BASE = {
  rows: [
    {
      workerId: 'usr_1',
      workerName: 'Ada Lovelace',
      minutes: 60,
      status: 'submitted' as const,
      detailHref: '/approvals/usr_1',
    },
  ],
  periodLabel: 'Aug 31 – Sep 6, 2026',
  prevPeriodHref: '/approvals?week=prev',
  nextPeriodHref: '/approvals?week=next',
  detail: {
    workerName: 'Ada Lovelace',
    periodLabel: 'Aug 31 – Sep 6, 2026',
    totalMinutes: 60,
    minutesByDay: [{ date: '2026-09-01', minutes: 60 }],
    entries: [approvalRow()],
    entriesHref: '/time',
  },
  onApprove: () => {},
  onReject: () => {},
}

describe('TimeApprovalWorkspace', () => {
  it('lists submitted workers with a path to the detail', () => {
    render(<TimeApprovalWorkspace {...BASE} />)

    expect(screen.getByRole('link', { name: /Ada Lovelace/ })).toHaveAttribute(
      'href',
      '/approvals/usr_1'
    )
  })

  it('approves and locks through the host callback', async () => {
    const onApprove = vi.fn()
    render(<TimeApprovalWorkspace {...BASE} onApprove={onApprove} />)

    await userEvent.click(
      screen.getByRole('button', { name: 'Approve & lock' })
    )

    expect(onApprove).toHaveBeenCalledTimes(1)
  })

  it('requires a reason before rejecting', async () => {
    const onReject = vi.fn()
    render(<TimeApprovalWorkspace {...BASE} onReject={onReject} />)

    await userEvent.click(screen.getByRole('button', { name: 'Reject' }))
    const dialog = await screen.findByRole('dialog', { name: /reject/i })
    expect(dialog).toBeInTheDocument()

    await userEvent.type(
      within(dialog).getByLabelText(/reason/i),
      'Wrong project'
    )
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Reject' })
    )

    expect(onReject).toHaveBeenCalledWith('Wrong project')
  })

  it('hides the detail when nothing is selected', () => {
    render(<TimeApprovalWorkspace {...BASE} detail={null} />)

    expect(
      screen.queryByRole('button', { name: 'Approve & lock' })
    ).toBeNull()
    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument()
  })

  it('keeps the project context visible on detail entries', () => {
    render(<TimeApprovalWorkspace {...BASE} />)

    expect(screen.getAllByText('Website rebuild').length).toBeGreaterThan(0)
  })
})

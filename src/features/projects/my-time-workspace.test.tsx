import '@testing-library/jest-dom/vitest'
import type { TimeEntry } from '@876/projects/shared/time/index'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { MyTimeWorkspace } from './my-time-workspace.js'

function entry(overrides: Partial<TimeEntry> = {}): TimeEntry {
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
    approvalStatus: 'draft',
    timesheetId: null,
    createdBy: 'usr_1',
    createdAt: 1788400000,
    updatedAt: 1788400000,
    ...overrides,
  }
}

const BASE = {
  weekLabel: 'Aug 31 – Sep 6, 2026',
  prevWeekHref: '/time?week=prev',
  nextWeekHref: '/time?week=next',
  totalMinutes: 60,
  days: [
    {
      date: '2026-09-01',
      minutes: 60,
      entries: [{ id: 'tte_1', label: 'Website rebuild', minutes: 60, href: '/time?entry=tte_1' }],
    },
  ],
  rejectionReason: null as string | null,
  logTimeHref: '/time?entry=new',
  weeklyEntryHref: '/time?view=weekly',
  canSubmit: true,
  onSubmit: () => {},
  entries: [
    { ...entry(), contextLabel: 'Website rebuild', workerLabel: 'Ada Lovelace' },
  ],
  entriesDetailBaseHref: '/time',
  onEditEntry: () => {},
  onDeleteEntry: () => {},
}

describe('MyTimeWorkspace', () => {
  it('renders the week switcher with prev/next destinations', () => {
    render(<MyTimeWorkspace {...BASE} />)

    expect(screen.getByText('Aug 31 – Sep 6, 2026')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /previous/i })).toHaveAttribute(
      'href',
      '/time?week=prev'
    )
    expect(screen.getByRole('link', { name: /next/i })).toHaveAttribute(
      'href',
      '/time?week=next'
    )
  })

  it('keeps the project context visible on every entry', () => {
    render(<MyTimeWorkspace {...BASE} />)

    expect(screen.getAllByText('Website rebuild').length).toBeGreaterThan(0)
  })

  it('submits the week through the host callback', async () => {
    const onSubmit = vi.fn()
    render(<MyTimeWorkspace {...BASE} onSubmit={onSubmit} />)

    await userEvent.click(screen.getByRole('button', { name: /submit/i }))

    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('shows the rejection reason when the sheet came back', () => {
    render(<MyTimeWorkspace {...BASE} rejectionReason="Wrong project" />)

    expect(screen.getByText(/Wrong project/)).toBeInTheDocument()
  })

})

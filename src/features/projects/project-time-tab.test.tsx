import '@testing-library/jest-dom/vitest'
import type { TimeEntry } from '@876/projects/shared/time/index'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ProjectTimeTab } from './project-time-tab.js'

function row(id: string): TimeEntry & { contextLabel: string; workerLabel: string } {
  return {
    object: 'time-entry',
    id,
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
    contextLabel: 'Design',
    workerLabel: 'Ada Lovelace',
  }
}

const BASE = {
  projectName: 'Website rebuild',
  entries: [row('tte_1')],
  entriesDetailBaseHref: '/projects/prj_1/time',
  days: [
    { date: '2026-09-01', minutes: 60, entries: [] },
  ],
  monthLabel: 'September 2026',
  monthStart: '2026-09-01',
  prevMonthHref: '/projects/prj_1/time?month=prev',
  nextMonthHref: '/projects/prj_1/time?month=next',
  logTimeBaseHref: '/projects/prj_1/time',
  onEditEntry: () => {},
  onDeleteEntry: () => {},
}

describe('ProjectTimeTab', () => {
  it('keeps the project context visible above the list', () => {
    render(<ProjectTimeTab {...BASE} />)

    expect(screen.getByText('Website rebuild')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'List' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })

  it('switches between List and Calendar views', async () => {
    render(<ProjectTimeTab {...BASE} />)

    await userEvent.click(screen.getByRole('tab', { name: 'Calendar' }))

    expect(screen.getByRole('tab', { name: 'Calendar' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(screen.getByText('September 2026')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('tab', { name: 'List' }))

    expect(screen.getByRole('tab', { name: 'List' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })

  it('routes row actions through the host callbacks in the ··· menu', async () => {
    const onDeleteEntry = vi.fn()
    render(<ProjectTimeTab {...BASE} onDeleteEntry={onDeleteEntry} />)

    await userEvent.click(
      screen.getByRole('button', { name: 'Actions for Design' })
    )
    await userEvent.click(
      await screen.findByRole('menuitem', { name: 'Delete' })
    )

    expect(onDeleteEntry).toHaveBeenCalledWith('tte_1')
  })
})

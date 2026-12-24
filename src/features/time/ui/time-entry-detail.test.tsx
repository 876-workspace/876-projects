import { render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it } from 'vitest'

import { TimeEntryDetail } from './time-entry-detail.js'
import type { TimeEntryRow } from './shared.js'

function entry(overrides: Partial<TimeEntryRow> = {}): TimeEntryRow {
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
    note: 'Deep work session',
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
    ...overrides,
  }
}

describe('TimeEntryDetail', () => {
  it('renders context, duration, worker, and approval', () => {
    render(
      <TimeEntryDetail entry={entry()} editHref="/time/entries/te_1/edit" />
    )

    expect(screen.getByText('Acme website')).toBeInTheDocument()
    expect(screen.getByText('2:30')).toBeInTheDocument()
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.getByText('submitted')).toBeInTheDocument()
  })

  it('describes a running entry without times', () => {
    render(
      <TimeEntryDetail
        entry={entry({
          startedAt: 1_757_891_200,
          endedAt: null,
          durationMinutes: null,
        })}
        editHref="/x"
      />
    )

    expect(screen.getByText(/running/)).toBeInTheDocument()
  })
})

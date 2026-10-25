import type { TimeEntry } from '@876/projects/shared/time/index'
import { describe, expect, it } from 'vitest'

import {
  timeEntryIssueId,
  timeEntryProjectId,
  toApprovalStatus,
  toTimeEntryRows,
} from './time-entry-rows.js'

function entry(overrides: Partial<TimeEntry> = {}): TimeEntry {
  return {
    object: 'time-entry',
    id: 'tte_1',
    organizationId: 'org_1',
    workerId: 'usr_1',
    workDate: '2024-01-15',
    startedAt: 1704273300,
    endedAt: 1704282300,
    durationMinutes: 150,
    source: 'manual',
    note: 'Wrote the migration',
    contextService: 'projects',
    contextResource: 'project',
    contextId: 'prj_1',
    parentContextResource: 'project',
    parentContextId: 'prj_1',
    approvalStatus: 'draft',
    timesheetId: null,
    createdBy: 'usr_1',
    createdAt: 1704273300,
    updatedAt: 1704273300,
    ...overrides,
  }
}

const LOOKUPS = {
  projectNames: new Map([['prj_1', 'Website rebuild']]),
  issueTitles: new Map([['iss_1', 'Ship the header']]),
}

describe('timeEntryProjectId', () => {
  it('prefers the parent project context', () => {
    expect(timeEntryProjectId(entry())).toBe('prj_1')
  })

  it('falls back to the entry context for project entries', () => {
    expect(
      timeEntryProjectId(
        entry({ parentContextId: null, contextId: 'prj_2' })
      )
    ).toBe('prj_2')
  })
})

describe('timeEntryIssueId', () => {
  it('returns the work-item context', () => {
    expect(
      timeEntryIssueId(entry({ contextResource: 'work-item', contextId: 'iss_1' }))
    ).toBe('iss_1')
  })

  it('returns null for project entries', () => {
    expect(timeEntryIssueId(entry())).toBeNull()
  })
})

describe('toApprovalStatus', () => {
  it('keeps the four statuses the table badges', () => {
    expect(toApprovalStatus('submitted')).toBe('submitted')
    expect(toApprovalStatus('approved')).toBe('approved')
    expect(toApprovalStatus('rejected')).toBe('rejected')
    expect(toApprovalStatus('draft')).toBe('draft')
  })

  it('treats a status the table does not know as a draft', () => {
    expect(toApprovalStatus('locked')).toBe('draft')
  })
})

describe('toTimeEntryRows', () => {
  it('names the project and the work item the entry points at', () => {
    expect(
      toTimeEntryRows(
        [entry({ contextResource: 'work-item', contextId: 'iss_1' })],
        LOOKUPS
      )[0]
    ).toMatchObject({
      id: 'tte_1',
      durationMinutes: 150,
      contextLabel: 'Website rebuild · Ship the header',
      workerLabel: 'usr_1',
    })
  })

  it('labels the worker when a label is known', () => {
    expect(
      toTimeEntryRows([entry()], LOOKUPS, { usr_1: 'Ada Lovelace' })[0]
    ).toMatchObject({ workerLabel: 'Ada Lovelace' })
  })

  it('locks submitted and approved rows for the table menu', () => {
    const [submitted, approved, draft] = toTimeEntryRows(
      [
        entry({ id: 'a', approvalStatus: 'submitted' }),
        entry({ id: 'b', approvalStatus: 'approved' }),
        entry({ id: 'c', approvalStatus: 'draft' }),
      ],
      LOOKUPS
    )

    expect(submitted.locked).toBe(true)
    expect(approved.locked).toBe(true)
    expect(draft.locked).toBe(false)
  })

  it('falls back to the references when a name is not in the lookups', () => {
    const rows = toTimeEntryRows(
      [
        entry({
          contextResource: 'work-item',
          contextId: 'iss_9',
          parentContextId: 'prj_9',
        }),
      ],
      LOOKUPS
    )

    expect(rows[0].contextLabel).toBe('prj_9 · iss_9')
  })
})

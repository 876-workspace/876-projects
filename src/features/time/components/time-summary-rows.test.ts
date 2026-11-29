import type { TimeEntry, Timesheet } from '@876/projects/shared/time/index'
import { describe, expect, it } from 'vitest'

import {
  entriesInPeriod,
  newestTimesheetFirst,
  timesheetForPeriod,
  toEntriesByTimesheet,
  toTimesheetSummaryEntries,
} from './time-summary-rows.js'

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
    note: null,
    contextService: 'projects',
    contextResource: 'project',
    contextId: 'prj_1',
    parentContextResource: 'project',
    parentContextId: 'prj_1',
    approvalStatus: 'submitted',
    timesheetId: 'tsh_1',
    createdBy: 'usr_1',
    createdAt: 1704273300,
    updatedAt: 1704273300,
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
    createdAt: 1704273300,
    updatedAt: 1704273300,
    ...overrides,
  }
}

const NAMES = new Map([['prj_1', 'Website rebuild']])

describe('toTimesheetSummaryEntries', () => {
  it('projects each entry onto the summary, naming its parent project', () => {
    expect(toTimesheetSummaryEntries([entry()], NAMES)).toEqual([
      {
        id: 'tte_1',
        startedAt: 1704273300,
        durationMinutes: 150,
        projectId: 'prj_1',
        projectName: 'Website rebuild',
      },
    ])
  })

  it('resolves a work-item entry to its parent project', () => {
    expect(
      toTimesheetSummaryEntries(
        [
          entry({
            contextResource: 'work-item',
            contextId: 'iss_1',
            parentContextId: 'prj_1',
          }),
        ],
        NAMES
      )[0]
    ).toMatchObject({ projectId: 'prj_1', projectName: 'Website rebuild' })
  })

  it('reports a still-running entry as nothing logged yet', () => {
    expect(
      toTimesheetSummaryEntries([entry({ durationMinutes: null })], NAMES)[0]
        .durationMinutes
    ).toBe(0)
  })
})

describe('toEntriesByTimesheet', () => {
  it('hands the grouping over as a plain record', () => {
    expect(toEntriesByTimesheet([entry()], NAMES)).toEqual({
      tsh_1: [
        {
          id: 'tte_1',
          startedAt: 1704273300,
          durationMinutes: 150,
          projectId: 'prj_1',
          projectName: 'Website rebuild',
        },
      ],
    })
  })

  it('groups the entries a sheet carries by that sheet', () => {
    const byTimesheet = toEntriesByTimesheet(
      [
        entry({ id: 'tte_1' }),
        entry({ id: 'tte_2' }),
        entry({ id: 'tte_3', timesheetId: 'tsh_2' }),
      ],
      NAMES
    )

    expect(byTimesheet.tsh_1?.map(({ id }) => id)).toEqual(['tte_1', 'tte_2'])
    expect(byTimesheet.tsh_2?.map(({ id }) => id)).toEqual(['tte_3'])
  })

  it('leaves out entries that belong to no sheet', () => {
    expect(
      toEntriesByTimesheet([entry({ timesheetId: null })], NAMES)
    ).toEqual({})
  })
})

describe('timesheetForPeriod', () => {
  it('finds the sheet whose date-only bounds cover exactly the period', () => {
    const sheet = timesheet()

    expect(
      timesheetForPeriod([sheet], { from: 1704067200, to: 1704671999 })
    ).toBe(sheet)
  })

  it('finds no sheet when the period differs', () => {
    expect(
      timesheetForPeriod([timesheet()], { from: 1704067200, to: 1704153600 })
    ).toBeNull()
  })
})

describe('newestTimesheetFirst', () => {
  it('orders the sheets by the period they cover', () => {
    const older = timesheet({ id: 'tsh_old', periodStart: '2024-01-01' })
    const newer = timesheet({ id: 'tsh_new', periodStart: '2024-01-08' })

    expect(
      newestTimesheetFirst([older, newer]).map(({ id }) => id)
    ).toEqual(['tsh_new', 'tsh_old'])
  })
})

describe('entriesInPeriod', () => {
  it('keeps the entries inside the period on both bounds', () => {
    const first = entry({ id: 'tte_first', startedAt: 1704067200, workDate: '2024-01-01' })
    const last = entry({ id: 'tte_last', startedAt: 1704671999, workDate: '2024-01-07' })
    const outside = entry({ id: 'tte_outside', startedAt: 1704672000, workDate: '2024-01-08' })

    expect(
      entriesInPeriod([first, last, outside], {
        from: 1704067200,
        to: 1704671999,
      }).map(({ id }) => id)
    ).toEqual(['tte_first', 'tte_last'])
  })

  it('falls back to the work date when the entry has no start', () => {
    const dated = entry({ id: 'tte_dated', startedAt: null, workDate: '2024-01-03' })

    expect(
      entriesInPeriod([dated], { from: 1704067200, to: 1704671999 }).map(
        ({ id }) => id
      )
    ).toEqual(['tte_dated'])
  })
})

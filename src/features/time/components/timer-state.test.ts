import type { TimeEntry } from '@876/projects/shared/time/index'
import { describe, expect, it } from 'vitest'

import { IDLE_TIMER_LABEL, toTimerState } from './timer-state.js'

function running(overrides: Partial<TimeEntry> = {}): TimeEntry {
  return {
    object: 'time-entry',
    id: 'tte_1',
    organizationId: 'org_1',
    workerId: 'usr_1',
    workDate: '2024-01-15',
    startedAt: 1704273300,
    endedAt: null,
    durationMinutes: null,
    source: 'timer',
    note: null,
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

describe('toTimerState', () => {
  it('reports no timer when nothing is running', () => {
    expect(toTimerState(null, new Map())).toEqual({
      running: false,
      startedAt: null,
      label: IDLE_TIMER_LABEL,
    })
  })

  it('names the project the timer is running against', () => {
    expect(
      toTimerState(running(), new Map([['prj_1', 'Website rebuild']]))
    ).toEqual({
      running: true,
      startedAt: 1704273300,
      label: 'Tracking Website rebuild',
    })
  })

  it('still reports a timer whose project the page cannot name', () => {
    expect(
      toTimerState(running({ parentContextId: 'prj_9', contextId: 'prj_9' }), new Map()).label
    ).toBe('Tracking another project')
  })

  it('resolves a work-item timer to its parent project name', () => {
    expect(
      toTimerState(
        running({ contextResource: 'work-item', contextId: 'iss_1' }),
        new Map([['prj_1', 'Website rebuild']])
      ).label
    ).toBe('Tracking Website rebuild')
  })
})

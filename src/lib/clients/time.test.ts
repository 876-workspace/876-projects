import { describe, expect, it } from 'vitest'

import {
  TIME_CONTEXT_SERVICE,
  toTimeContext,
  timePeriodToDateRange,
  unixSecondsToDateOnly,
} from './time.js'

describe('toTimeContext', () => {
  it('maps a project entry to the project context with itself as parent', () => {
    expect(toTimeContext('prj_1')).toEqual({
      contextService: TIME_CONTEXT_SERVICE,
      contextResource: 'project',
      contextId: 'prj_1',
      parentContextResource: 'project',
      parentContextId: 'prj_1',
    })
  })

  it('maps a work-item entry under its project parent', () => {
    const context = toTimeContext('prj_1', 'iss_7')

    expect(context).toEqual({
      contextService: 'projects',
      contextResource: 'work-item',
      contextId: 'iss_7',
      parentContextResource: 'project',
      parentContextId: 'prj_1',
    })
  })

  it('treats a blank issue id as a project entry', () => {
    expect(toTimeContext('prj_1', '  ').contextResource).toBe('project')
  })

  it('always scopes entries to the projects service', () => {
    expect(toTimeContext('prj_1', 'iss_7').contextService).toBe('projects')
  })
})

describe('unixSecondsToDateOnly', () => {
  it('formats epoch seconds as a date-only string', () => {
    expect(unixSecondsToDateOnly(1788400000)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('formats midnight boundaries without time leakage', () => {
    expect(unixSecondsToDateOnly(0)).toBe('1970-01-01')
  })
})

describe('timePeriodToDateRange', () => {
  it('maps a period to date-only bounds for the Time filter', () => {
    const range = timePeriodToDateRange({ from: 1788400000, to: 1788486400 })

    expect(range.from).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(range.to).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(range.from <= range.to).toBe(true)
  })
})

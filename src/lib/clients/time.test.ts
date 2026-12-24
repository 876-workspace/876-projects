import { describe, expect, it } from 'vitest'

import {
  TIME_CONTEXT_SERVICE,
  toTimeContext,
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
})

describe('unixSecondsToDateOnly', () => {
  it('formats midnight boundaries without time leakage', () => {
    expect(unixSecondsToDateOnly(0)).toBe('1970-01-01')
  })
})

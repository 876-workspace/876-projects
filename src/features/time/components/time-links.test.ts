import { describe, expect, it } from 'vitest'

import { projectTimeHref, withEntryParam } from './time-links.js'

describe('projectTimeHref', () => {

  it('encodes an id that would otherwise break the path', () => {
    expect(projectTimeHref('prj/1')).toBe('/projects/prj%2F1/time')
  })
})

describe('withEntryParam', () => {

  it('extends a base that already carries the period', () => {
    expect(withEntryParam('/time?from=1&to=2', 'tme_1')).toBe(
      '/time?from=1&to=2&entry=tme_1'
    )
  })
})

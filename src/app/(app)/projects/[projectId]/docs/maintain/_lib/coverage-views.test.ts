import { describe, expect, it } from 'vitest'

import { coverageQuery } from './coverage-views.js'

describe('coverage views (D11)', () => {

  it('reads a known view from the URL and drops unknown values', () => {
    expect(coverageQuery({ view: 'outdated-pages' })).toEqual({
      view: 'outdated-pages',
    })
    expect(coverageQuery({ view: 'nope' })).toEqual({})
  })
})

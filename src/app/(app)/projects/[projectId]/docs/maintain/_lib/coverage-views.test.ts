import { describe, expect, it } from 'vitest'

import { COVERAGE_FIELDS, coverageQuery } from './coverage-views.js'

describe('coverage views (D11)', () => {
  it('offers the five saved views', () => {
    const view = COVERAGE_FIELDS.find((field) => field.paramKey === 'view')
    expect(
      view && view.kind === 'select'
        ? view.options.map((option) => option.label)
        : []
    ).toEqual([
      'Everything',
      'Undocumented endpoints',
      'Undocumented SDK methods',
      'Outdated pages',
      'Missing error references',
      'Awaiting publication',
    ])
  })

  it('reads a known view from the URL and drops unknown values', () => {
    expect(coverageQuery({ view: 'outdated-pages' })).toEqual({
      view: 'outdated-pages',
    })
    expect(coverageQuery({ view: 'nope' })).toEqual({})
  })
})

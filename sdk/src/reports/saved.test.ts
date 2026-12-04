import { describe, expect, it } from 'vitest'

import { checkSavedReportSpec, readSavedReportSpec } from './saved.js'

const spec = {
  key: 'issue-details',
  scope: { type: 'organization' },
  period: { key: 'last-30-days' },
  columns: ['identifier', 'title'],
  filters: { field: 'priority', op: 'eq', value: 'high' },
  sort: [{ field: 'identifier', direction: 'asc' }],
}

describe('saved report spec', () => {
  it('accepts a spec the definition allows', () => {
    expect(checkSavedReportSpec(spec).error).toBeNull()
    expect(readSavedReportSpec(spec)?.dropped).toEqual([])
  })

  it.each([
    [{ ...spec, columns: ['salary'] }, 'salary'],
    [{ ...spec, filters: { field: 'salary', op: 'eq', value: 1 } }, 'salary'],
    [{ ...spec, key: 'salaries' }, 'salaries'],
    [{ ...spec, cursor: 'abc' }, 'cursor'],
  ])('refuses %j', (input, named) => {
    expect(checkSavedReportSpec(input).error).toContain(named)
  })

  it('drops only the parts that no longer validate, naming them', () => {
    const read = readSavedReportSpec({
      ...spec,
      columns: ['identifier', 'salary'],
      filters: {
        and: [
          { field: 'priority', op: 'eq', value: 'high' },
          { field: 'salary', op: 'gt', value: 1 },
        ],
      },
      sort: [{ field: 'salary', direction: 'asc' }],
    })

    expect(read?.dropped).toEqual([
      'column "salary"',
      'sort "salary"',
      'filter "salary"',
    ])
    expect(read?.spec).toEqual({
      key: 'issue-details',
      scope: { type: 'organization' },
      period: { key: 'last-30-days' },
      columns: ['identifier'],
      filters: { and: [{ field: 'priority', op: 'eq', value: 'high' }] },
    })
    expect(checkSavedReportSpec(read?.spec).error).toBeNull()
  })

  it('drops a whole `or` rather than narrowing it', () => {
    const read = readSavedReportSpec({
      ...spec,
      filters: {
        or: [
          { field: 'priority', op: 'eq', value: 'high' },
          { field: 'salary', op: 'gt', value: 1 },
        ],
      },
    })

    expect(read?.spec?.filters).toBeUndefined()
    expect(read?.dropped).toEqual(['filter "salary"'])
  })

  it('reports an unusable scope and an unknown report', () => {
    expect(
      readSavedReportSpec({
        key: 'scope-changes',
        scope: { type: 'organization' },
      })
    ).toMatchObject({ spec: null, dropped: ['scope'] })
    expect(readSavedReportSpec({ ...spec, key: 'salaries' })).toBeNull()
  })
})

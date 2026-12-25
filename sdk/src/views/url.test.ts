import { describe, expect, it } from 'vitest'

import { testResource } from './__fixtures__/resource.js'
import {
  applyViewStateToSearchParams,
  base64UrlDecode,
  base64UrlEncode,
  decodeViewState,
  encodeViewState,
} from './url.js'
import type { ViewUrlState } from './schemas.js'

const state: ViewUrlState = {
  view: 'system:all',
  filter: {
    logic: 'and',
    conditions: [
      { field: 'name', operator: 'contains', value: 'Test Person ünï' },
    ],
  },
  sort: [
    { field: 'name', direction: 'asc' },
    { field: 'age', direction: 'desc' },
  ],
  columns: ['age', 'name'],
  group: 'tier',
  density: 'compact',
  wrapText: false,
}

describe('view state in the URL', () => {
  it('round-trips every part', () => {
    const encoded = encodeViewState(state)
    expect(encoded.sort).toBe('name,-age')
    expect(encoded.columns).toBe('age,name')
    expect(decodeViewState(encoded, testResource)).toEqual({
      state,
      errors: [],
    })
  })

  it('round-trips through URLSearchParams', () => {
    const params = applyViewStateToSearchParams(
      new URLSearchParams('q=a&cursor=x'),
      state
    )
    expect(params.get('q')).toBe('a')
    expect(decodeViewState(params, testResource).state).toEqual(state)
    const cleared = applyViewStateToSearchParams(params, {})
    expect([...cleared.keys()]).toEqual(['q'])
  })

  it('distinguishes inherited conditions from an explicitly empty draft', () => {
    const view = 'saved:sv_example'
    const filter = { logic: 'and' as const, conditions: [] }
    expect(encodeViewState({})).toEqual({})
    expect(
      decodeViewState(encodeViewState({ view }), testResource).state
    ).toEqual({ view })
    expect(
      decodeViewState(encodeViewState({ view, filter }), testResource).state
    ).toEqual({ view, filter })
    expect(decodeViewState({ view, filter: '' }, testResource).state).toBeNull()
  })

  it('round-trips an explicitly cleared sort and group', () => {
    expect(
      decodeViewState(encodeViewState({ sort: [], group: null }), testResource)
    ).toEqual({ state: { sort: [], group: null }, errors: [] })
  })

  it('encodes base64url without padding or unsafe characters', () => {
    const text = '??>>~~ünï'
    const encoded = base64UrlEncode(text)
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/)
    expect(base64UrlDecode(encoded)).toBe(text)
  })

  it('reports bad input without returning executable state', () => {
    const result = decodeViewState({
      view: 'bogus',
      filter: '!!!not base64!!!',
      sort: 'name,name',
      columns: 'a,,b',
      group: '__proto__',
    })
    expect(result.state).toBeNull()
    expect(result.errors.map((e) => e.param).sort()).toEqual([
      'columns',
      'filter',
      'group',
      'sort',
      'view',
    ])
  })

  it('reports invalid JSON and invalid trees separately', () => {
    const notJson = base64UrlEncode('{oops')
    const notTree = base64UrlEncode(JSON.stringify({ logic: 'and' }))
    expect(decodeViewState({ filter: notJson }).errors[0].code).toBe(
      'views/invalid-filter-json'
    )
    expect(decodeViewState({ filter: notTree }).errors[0].code).toBe(
      'views/invalid-filter-tree'
    )
    expect(decodeViewState({ filter: 'a'.repeat(9000) }).errors[0].code).toBe(
      'views/invalid-filter-encoding'
    )
  })

  it('does not return executable partial state', () => {
    const result = decodeViewState(
      { view: 'system:all', sort: 'name,-nope' },
      testResource
    )
    expect(result.state).toBeNull()
    expect(result.errors).toHaveLength(1)
  })

  it('checks parts against the resource', () => {
    const result = decodeViewState(
      {
        view: 'system:missing',
        filter: base64UrlEncode(
          JSON.stringify({
            logic: 'and',
            conditions: [{ field: 'nope', operator: 'is', value: 'a' }],
          })
        ),
        columns: 'zzz',
        group: 'name',
      },
      testResource
    )
    expect(result.state).toBeNull()
    expect(result.errors).toHaveLength(4)
  })

  it('accepts saved view refs and arrays of values', () => {
    expect(
      decodeViewState({ view: ['saved:abc123', 'x'] }, testResource).state?.view
    ).toBe('saved:abc123')
  })
})

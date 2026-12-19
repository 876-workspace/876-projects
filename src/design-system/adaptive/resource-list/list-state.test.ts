import { describe, expect, it } from 'vitest'

import { chooseListState } from './list-state'

describe('chooseListState', () => {
  it('shows rows when there are some', () => {
    expect(
      chooseListState({ error: null, count: 3, filtered: false })
    ).toBeNull()
  })

  it('tells empty from no results', () => {
    expect(chooseListState({ error: null, count: 0, filtered: false })).toBe(
      'empty'
    )
    expect(chooseListState({ error: null, count: 0, filtered: true })).toBe(
      'no-results'
    )
  })

  it('reads a failure as offline, no access or an error', () => {
    const error = { message: 'Failed', code: 'network/failed' }
    expect(
      chooseListState({ error, count: 0, filtered: false, online: false })
    ).toBe('offline')
    expect(
      chooseListState({
        error: { message: 'No', code: 'auth/forbidden' },
        count: 0,
        filtered: false,
      })
    ).toBe('access')
    expect(chooseListState({ error, count: 0, filtered: false })).toBe('error')
  })
})

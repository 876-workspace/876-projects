import { describe, expect, it } from 'vitest'

import { chooseListState } from './list-state'

describe('chooseListState', () => {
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

  it('reads the transport offline code as offline even if the browser flag says online', () => {
    expect(
      chooseListState({
        error: { code: 'network/offline', message: 'x' },
        count: 0,
        filtered: false,
        online: true,
      })
    ).toBe('offline')
  })

  it('never shows a cancelled request as a failure', () => {
    expect(
      chooseListState({
        error: { code: 'request/cancelled', message: 'x' },
        count: 0,
        filtered: true,
      })
    ).toBeNull()
  })
})

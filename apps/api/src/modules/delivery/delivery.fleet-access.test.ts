import { describe, expect, it } from 'vitest'
import { canSee, hiddenAccountRefs } from './delivery.fleet-access.js'
import { readingChanged } from './delivery.usage-history.js'

describe('fleet access', () => {
  const mine = { ownerUserId: 'u1', visibility: 'private' }
  it('shows a private record to its owner only', () => {
    expect(canSee({ userId: 'u1' }, mine)).toBe(true)
    expect(canSee({ userId: 'u2' }, mine)).toBe(false)
  })
  it('shows an organization record to every member', () => {
    expect(
      canSee({ userId: 'u2' }, { ownerUserId: 'u1', visibility: 'organization' })
    ).toBe(true)
  })
  it('shows unowned organization-enrolled records to signed-in web users as well as service credentials', () => {
    const orgDaemonRecord = { ownerUserId: null, visibility: 'private' }
    expect(canSee({ userId: 'u1' }, orgDaemonRecord)).toBe(true)
    expect(canSee({ userId: 'u2' }, orgDaemonRecord)).toBe(true)
    expect(canSee({ userId: null }, orgDaemonRecord)).toBe(true)
    expect(canSee(undefined, orgDaemonRecord)).toBe(true)
  })
  it('hides only another user private accounts while keeping unowned and unregistered account refs visible', () => {
    const accounts = [
      { accountRef: 'a', ...mine },
      { accountRef: 'b', ownerUserId: 'u2', visibility: 'private' },
      { accountRef: 'c', ownerUserId: null, visibility: 'private' },
      { accountRef: 'd', ownerUserId: 'u2', visibility: 'organization' },
    ]
    const hiddenForU1 = hiddenAccountRefs({ userId: 'u1' }, accounts)
    expect([...hiddenForU1]).toEqual(['b'])
    expect(hiddenForU1.has('unregistered_ref')).toBe(false)
    expect([...hiddenAccountRefs({ userId: null }, accounts)]).toEqual([])
  })
})

describe('readingChanged', () => {
  const base = { state: 'available', cleared: false, usedPercent: 10, resetsAt: 100n }
  it('records the first reading', () => expect(readingChanged(null, base)).toBe(true))
  it('ignores a move under a point', () =>
    expect(readingChanged(base, { ...base, usedPercent: 10.9 })).toBe(false))
  it('records a point or more', () =>
    expect(readingChanged(base, { ...base, usedPercent: 11 })).toBe(true))
  it('records a state change and a moved reset', () => {
    expect(readingChanged(base, { ...base, state: 'exhausted' })).toBe(true)
    expect(readingChanged(base, { ...base, resetsAt: 200n })).toBe(true)
  })
  it('records a percent that appears or disappears', () =>
    expect(readingChanged(base, { ...base, usedPercent: null })).toBe(true))
})

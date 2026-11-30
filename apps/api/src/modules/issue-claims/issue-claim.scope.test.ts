import { describe, expect, it } from 'vitest'
import { scopesOverlap } from './issue-claim.scope.js'

describe('scopesOverlap', () => {
  it('overlaps when one directory contains the other', () => {
    expect(scopesOverlap(['apps/api/**'], ['apps/api/src/a.ts'])).toBe(true)
    expect(scopesOverlap(['apps/api/src/a.ts'], ['apps/api/**'])).toBe(true)
    expect(scopesOverlap(['sdk/src/**'], ['sdk/src/**'])).toBe(true)
  })
  it('does not overlap disjoint directories', () => {
    expect(scopesOverlap(['apps/api/**'], ['sdk/**', 'cli/src/*.ts'])).toBe(
      false
    )
    expect(scopesOverlap(['apps/api/src/a/**'], ['apps/api/src/b/**'])).toBe(
      false
    )
  })
  it('treats a root wildcard as overlapping everything', () => {
    expect(scopesOverlap(['**'], ['sdk/src/a.ts'])).toBe(true)
  })
  it('lets an empty scope overlap nothing', () => {
    expect(scopesOverlap([], ['**'])).toBe(false)
    expect(scopesOverlap(['**'], [])).toBe(false)
    expect(scopesOverlap([' '], ['a/**'])).toBe(false)
  })
})

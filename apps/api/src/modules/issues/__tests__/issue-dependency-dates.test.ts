import { describe, expect, it } from 'vitest'
import {
  dependencyDateBound,
  worsensDependencyDates,
} from '../issue-dependency-dates.js'

describe('dependency dates', () => {
  const predecessor = { plannedStartDate: 1000n, plannedFinishDate: 2000n }
  const rule = { type: 'finish-to-start', lagMinutes: -1 }

  it.each([
    ['finish-to-start', 'start', 1940],
    ['start-to-start', 'start', 940],
    ['finish-to-finish', 'finish', 1940],
    ['start-to-finish', 'finish', 940],
  ])('computes the %s endpoint with signed lead', (type, kind, bound) => {
    expect(dependencyDateBound({ type, lagMinutes: -1 }, predecessor)).toEqual({
      kind,
      bound,
    })
  })

  it('does not guess an absent bound or unknown rule', () => {
    expect(dependencyDateBound(rule, { plannedFinishDate: null })).toBeNull()
    expect(
      dependencyDateBound({ ...rule, type: 'unknown' }, predecessor)
    ).toBeNull()
  })

  const pair = (start: number | null) => ({
    predecessor,
    successor: { plannedStartDate: start },
  })

  it('allows equality and only reports a new or worse violation', () => {
    expect(worsensDependencyDates(rule, pair(1940), pair(1939))).toBe(true)
    expect(worsensDependencyDates(rule, pair(2000), pair(1940))).toBe(false)
    expect(worsensDependencyDates(rule, pair(1900), pair(1900))).toBe(false)
    expect(worsensDependencyDates(rule, pair(1900), pair(1910))).toBe(false)
    expect(worsensDependencyDates(rule, pair(1900), pair(1899))).toBe(true)
    expect(worsensDependencyDates(rule, pair(null), pair(1899))).toBe(true)
  })

  it('also detects violations introduced by changing the predecessor', () => {
    const before = pair(2000)
    expect(
      worsensDependencyDates(rule, before, {
        ...before,
        predecessor: { ...predecessor, plannedFinishDate: 2061n },
      })
    ).toBe(true)
  })
})

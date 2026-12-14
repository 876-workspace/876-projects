import { describe, expect, it } from 'vitest'
import { isIdleUnplannedCard } from './idle-card'

describe('isIdleUnplannedCard', () => {
  const card = { terminal: false, unplanned: true, issueKey: null, stage: null }
  const idle = { state: 'inactive' as const }
  it('marks a parked no-Issue session idle, even with finished children', () => {
    expect(isIdleUnplannedCard(card, idle, [{ state: 'ended', live: false }])).toBe(true)
  })
  it.each(['live', 'quiet'] as const)('does not mistake a %s connection for tracked work', (state) => {
    expect(isIdleUnplannedCard(card, { state }, [])).toBe(true)
    expect(isIdleUnplannedCard(card, {
      state, taskCounts: { total: 1, completed: 0, inProgress: 1 },
    }, [])).toBe(false)
    expect(isIdleUnplannedCard(card, {
      state, assignment: { task: null, brief: { id: 'brief_1', title: 'Implement' } },
    }, [])).toBe(false)
  })

  it('keeps an actionable stage visible even without tracked work', () => {
    expect(isIdleUnplannedCard({ ...card, stage: 'waiting' }, { state: 'live' }, [])).toBe(false)
    expect(isIdleUnplannedCard({ ...card, stage: 'blocked' }, { state: 'quiet' }, [])).toBe(false)
  })

  it('keeps real work and queued children out of the idle state', () => {
    expect(isIdleUnplannedCard(card, idle, [{ state: 'live', live: true }])).toBe(false)
    expect(isIdleUnplannedCard(card, idle, [{ state: 'quiet', live: false, queued: true }])).toBe(false)
  })
  it('preserves queued, assigned, and finished labels', () => {
    expect(isIdleUnplannedCard(card, { ...idle, queued: true }, [])).toBe(false)
    expect(isIdleUnplannedCard({ ...card, issueKey: 'ISSUE' }, idle, [])).toBe(false)
    expect(isIdleUnplannedCard({ ...card, terminal: true }, idle, [])).toBe(false)
  })
})

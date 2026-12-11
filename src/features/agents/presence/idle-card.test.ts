import { describe, expect, it } from 'vitest'
import { isIdleUnplannedCard } from './idle-card'

describe('isIdleUnplannedCard', () => {
  const card = { terminal: false, unplanned: true, issueKey: null }
  const idle = { state: 'inactive' as const }
  it('marks a parked no-Issue session idle, even with finished children', () => {
    expect(isIdleUnplannedCard(card, idle, [{ state: 'ended', live: false }])).toBe(true)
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

import { describe, expect, it } from 'vitest'
import { selectRuntimeCards, type RuntimeCardFacts } from './cards.js'

const base: RuntimeCardFacts = {
  boundary: 'tool',
  presenceState: 'live',
  previousPresenceState: 'live',
  executionId: 'exe_1',
  harness: 'codex',
}

describe('guidance cards', () => {
  it('selects nothing on a healthy tool boundary', () => {
    expect(selectRuntimeCards(base)).toEqual([])
  })

  it('selects the startup card on the startup boundary', () => {
    const cards = selectRuntimeCards({ ...base, boundary: 'startup' })
    expect(cards.map((c) => c.id)).toEqual(['startup'])
    expect(cards[0]?.text).toContain('Execution: exe_1')
  })

  it('selects the resume card on the resume boundary', () => {
    const cards = selectRuntimeCards({ ...base, boundary: 'resume' })
    expect(cards.map((c) => c.id)).toEqual(['resume'])
  })

  it('fires the presence-loss card only on the live -> non-live transition', () => {
    const transition = selectRuntimeCards({
      ...base,
      presenceState: 'offline',
      previousPresenceState: 'live',
    })
    expect(transition.map((c) => c.id)).toEqual(['presence-loss'])
    // Still offline on the next event: no repeat injection.
    const steady = selectRuntimeCards({
      ...base,
      presenceState: 'offline',
      previousPresenceState: 'offline',
    })
    expect(steady).toEqual([])
    // Unknown history: stay quiet rather than spam.
    const unknown = selectRuntimeCards({
      ...base,
      presenceState: 'offline',
      previousPresenceState: null,
    })
    expect(unknown).toEqual([])
  })
})

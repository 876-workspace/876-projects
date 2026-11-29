import { describe, expect, it } from 'vitest'
import {
  cycleCard,
  delegationCard,
  issueCard,
  goalCard,
  presenceLossCard,
  resumeCard,
  selectRuntimeCards,
  startupCard,
  todoDegradedCard,
  type RuntimeCardFacts,
} from './cards.js'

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

  it('carries admission detail in the presence-loss card when derived', () => {
    const card = presenceLossCard({
      ...base,
      presenceState: 'offline',
      admissionState: 'repair_required',
      admissionReason: 'observer-not-attached',
    })
    expect(card.text).toContain('repair_required')
    expect(card.text).toContain('observer-not-attached')
    expect(card.text).toContain('orientation only')
  })

  it('reports admission facts in startup and resume cards', () => {
    const started = startupCard({
      ...base,
      admissionState: 'pending',
      enforcementLevel: 'L2',
      guardProven: true,
    })
    expect(started.text).toContain('Enforcement: L2')
    expect(started.text).toContain('Guard: proven')
    expect(resumeCard(base).text).toContain('re-verify after resume')
  })

  it('keeps todo degradation separate from presence', () => {
    const card = todoDegradedCard({
      nativeTool: 'update_plan',
      mirror: 'degraded',
      presenceAdmitted: true,
    })
    expect(card.text).toContain('Projects fallback: active')
    expect(card.text).toContain('does not become a presence outage')
  })

  it('builds work-structure cards without commanding the model', () => {
    expect(delegationCard().text).toContain('never inherited as proof')
    expect(delegationCard().text).toContain('the execution.report workflow (execution=session id')
    expect(issueCard().text).toContain('never a new Issue')
    expect(issueCard().text).toContain('independently verifiable')
    expect(goalCard().text).toContain('observable outcome')
    expect(cycleCard().text).toContain('timebox')
    for (const card of [
      delegationCard(),
      issueCard(),
      goalCard(),
      cycleCard(),
    ])
      expect(card.text.length).toBeLessThan(600)
  })
})

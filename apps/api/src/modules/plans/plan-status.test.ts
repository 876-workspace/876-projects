import { describe, expect, it } from 'vitest'
import { planCompletionHops, transitionPlanStatus } from './plan-status.js'

describe('plan-status helpers', () => {

  it('enforces transitionPlanStatus lifecycle rules', () => {
    expect(transitionPlanStatus('draft', 'active')).toEqual({ ok: true })
    expect(transitionPlanStatus('active', 'completed')).toEqual({ ok: true })
    expect(transitionPlanStatus('draft', 'completed')).toEqual({
      ok: false,
      error: 'Cannot move plan status from draft to completed.',
    })
    expect(transitionPlanStatus('completed', 'active')).toEqual({
      ok: false,
      error: 'Cannot move plan status from completed to active.',
    })
  })

  it('computes valid completion hops through active for null and draft Plans', () => {
    expect(planCompletionHops(null)).toEqual(['active', 'completed'])
    expect(planCompletionHops(undefined)).toEqual(['active', 'completed'])
    expect(planCompletionHops('draft')).toEqual(['active', 'completed'])
    expect(planCompletionHops('active')).toEqual(['completed'])
    expect(planCompletionHops('completed')).toEqual([])
    expect(planCompletionHops('superseded')).toEqual([])
    expect(planCompletionHops('unknown')).toEqual([])
  })
})

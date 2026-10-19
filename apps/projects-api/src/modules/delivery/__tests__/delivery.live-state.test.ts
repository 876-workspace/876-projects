import { describe, expect, it } from 'vitest'
import {
  classifyLiveDelivery,
  type LiveStateEvidence,
} from '../delivery.live-state.js'

const base: LiveStateEvidence = {
  now: 1_000_000,
  liveAgents: 0,
  nonterminal: true,
  lastActivityAt: 1,
}
describe('live delivery lifecycle', () => {
  it.each([
    [{ liveAgents: 1 }, 'live', true],
    [{ liveAgents: 1, verifying: true }, 'verifying', true],
    [{ readiness: 'ready' }, 'ready-to-finalize', true],
    [{ readiness: 'ready', liveAgents: 1 }, 'live', true],
    [
      { readiness: 'not-ready', lastActivityAt: base.now },
      'needs-attention',
      true,
    ],
    [
      { nonterminal: false, interruptedAt: base.now - 10 },
      'interrupted-recently',
      true,
    ],
    [{ rootLeaseLive: true, nextReady: true }, 'needs-attention', true],
    [
      { nextReady: true, lastChildFinishedAt: base.now - 300 },
      'needs-attention',
      true,
    ],
    [
      { nextReady: true, lastChildFinishedAt: base.now - 301 },
      'needs-attention',
      true,
    ],
    [
      {
        declaredWait: {
          reason: 'Waiting on CI',
          expectedUntil: base.now + 100,
        },
      },
      'waiting',
      true,
    ],
    [
      { declaredWait: { reason: 'Expired', expectedUntil: base.now } },
      'needs-attention',
      true,
    ],
    [
      { blocked: true, lastActivityAt: base.now - 1800 },
      'needs-attention',
      true,
    ],
    [{ paused: true, lastActivityAt: base.now }, 'needs-attention', true],
    [{ lastActivityAt: base.now - 1800 }, 'needs-attention', true],
    [{ lastActivityAt: base.now - 1801 }, 'needs-attention', true],
    [{ lastActivityAt: base.now - 18000 }, 'needs-attention', true],
    [{ lastActivityAt: base.now - 18001 }, 'needs-attention', true],
    [
      { nonterminal: false, completedAt: base.now - 17999 },
      'completed-recently',
      true,
    ],
    [
      { nonterminal: false, completedAt: base.now - 18001 },
      'needs-attention',
      false,
    ],
    [
      { nonterminal: false, failedAt: base.now - 17999 },
      'failed-recently',
      true,
    ],
    [
      { nonterminal: false, failedAt: base.now - 18001 },
      'needs-attention',
      false,
    ],
  ] as const)('classifies %j', (patch, state, visible) => {
    expect(classifyLiveDelivery({ ...base, ...patch })).toMatchObject({
      state,
      homeVisible: visible,
    })
  })
  it('does not mutate canonical status on stale presence', () => {
    const input = { ...base }
    classifyLiveDelivery(input)
    expect(input).toEqual(base)
  })
})

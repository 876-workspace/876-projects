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
    [{ rootLeaseLive: true, nextReady: true }, 'handoff', true],
    [{ nextReady: true, lastChildFinishedAt: base.now - 300 }, 'handoff', true],
    [
      { nextReady: true, lastChildFinishedAt: base.now - 301 },
      'needs-attention',
      false,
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
      false,
    ],
    [{ blocked: true, lastActivityAt: base.now - 1800 }, 'blocked', true],
    [{ paused: true, lastActivityAt: base.now }, 'paused', true],
    [{ lastActivityAt: base.now - 1800 }, 'waiting', true],
    [{ lastActivityAt: base.now - 1801 }, 'waiting', true],
    [{ lastActivityAt: base.now - 18000 }, 'waiting', true],
    [{ lastActivityAt: base.now - 18001 }, 'needs-attention', false],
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

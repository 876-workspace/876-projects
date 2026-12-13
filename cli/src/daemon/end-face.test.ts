import { describe, expect, it } from 'vitest'

import type { ExitClassification } from './classify.js'
import { classifyEndFace, endFaceSummary } from './end-face.js'

const base: ExitClassification = {
  outcome: 'failed',
  runtimeStatus: 'exited',
  endReason: null,
  endDetail: null,
  endClass: 'crash',
  quota: null,
}
const raw =
  "You've hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro) or try again at 9:15 PM."

describe('classifyEndFace', () => {
  it('reads a quota stop as out of quota with its reset time, never the raw text', () => {
    const face = classifyEndFace({
      ...base,
      endReason: 'usage-limit',
      quota: { limitText: raw, resetAt: 1_800_000_000 },
    })
    expect(face).toEqual({ reason: 'out of quota', resetsAt: 1_800_000_000 })
    expect(JSON.stringify(face)).not.toMatch(/https?:|hit your/)
    expect(endFaceSummary(face!)).toBe('Stopped: out of quota.')
  })

  it.each([
    [{ endReason: 'crashed' }, 'crashed'],
    [{ endReason: 'oom' }, 'oom-killed'],
    [{ endReason: 'exited-without-report' }, 'crashed'],
    [{ endReason: 'permission-denied' }, 'crashed'],
    [
      {
        endReason: 'canceled',
        outcome: 'cancelled',
        runtimeStatus: 'cancelled',
      },
      'cancelled',
    ],
    [{ endReason: 'max-runtime' }, 'cancelled'],
    [{ endReason: 'timed-out' }, 'cancelled'],
    [{ endReason: 'lost', runtimeStatus: 'lost' }, 'lost'],
    [{ endReason: 'auth' }, 'never started', 'auth'],
    [{ endReason: 'startup-timeout' }, 'never started', 'startup-timeout'],
    [{ endReason: 'no-work' }, 'never started', 'no-work'],
    [{ runtimeStatus: 'startup_failed' }, 'never started', 'startup-failed'],
    [{ endReason: 'crashed', modelError: true }, 'never started', 'model'],
    [{ outcome: 'handed_off', endReason: null }, 'taken over'],
  ] as const)('%o → %s', (patch, reason, cause?: string) => {
    expect(
      classifyEndFace({ ...base, ...(patch as Partial<ExitClassification>) })
    ).toEqual({ reason, resetsAt: null, ...(cause ? { cause } : {}) })
  })

  it('has no reason for a clean end', () => {
    expect(
      classifyEndFace({ ...base, outcome: 'completed', endReason: 'completed' })
    ).toBeNull()
  })
})

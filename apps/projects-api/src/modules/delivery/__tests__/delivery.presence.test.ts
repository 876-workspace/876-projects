import { describe, expect, it } from 'vitest'
import { resolveExecutionPresence } from '../delivery.presence.js'

describe('execution presence', () => {
  it('requires a running execution and fresh execution or session evidence', () => {
    expect(
      resolveExecutionPresence(
        { status: 'running', lastActivityAt: 10_000, sessionLastSeenAt: null },
        10_008
      )
    ).toMatchObject({ state: 'live', ageSeconds: 8, expiresAt: 10_060 })
    expect(
      resolveExecutionPresence(
        { status: 'running', lastActivityAt: 10_000, sessionLastSeenAt: 10_055 },
        10_058
      ).lastActivityAt
    ).toBe(10_055)
    expect(
      resolveExecutionPresence(
        { status: 'queued', lastActivityAt: 10_000, sessionLastSeenAt: 10_058 },
        10_058
      ).state
    ).toBe('offline')
  })

  it.each([
    ['recent', 61],
    ['idle', 121],
    ['stale', 16 * 60],
  ] as const)('classifies a running execution as %s after %i seconds', (expected, age) => {
    expect(
      resolveExecutionPresence(
        { status: 'running', lastActivityAt: 10_000, sessionLastSeenAt: null },
        10_000 + age
      ).state
    ).toBe(expected)
  })
})

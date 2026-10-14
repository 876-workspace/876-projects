import { describe, expect, it } from 'vitest'
import { resolveExecutionPresence } from '../delivery.presence.js'

describe('execution presence', () => {
  it('requires a running execution and fresh execution or session evidence', () => {
    expect(
      resolveExecutionPresence(
        {
          status: 'running',
          lastActivityAt: 10_000,
          sessionLastSeenAt: null,
          leaseObservedAt: 10_000,
        },
        10_008
      )
    ).toMatchObject({
      state: 'live',
      basis: 'lease',
      ageSeconds: 8,
      expiresAt: 10_090,
    })
    expect(
      resolveExecutionPresence(
        {
          status: 'running',
          lastActivityAt: 10_000,
          sessionLastSeenAt: 10_055,
        },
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
    ['recent', 91],
    ['idle', 301],
    ['stale', 30 * 60 + 1],
  ] as const)(
    'classifies a running execution as %s after %i seconds',
    (expected, age) => {
      expect(
        resolveExecutionPresence(
          {
            status: 'running',
            lastActivityAt: 10_000,
            sessionLastSeenAt: null,
          },
          10_000 + age
        ).state
      ).toBe(expected)
    }
  )
  it('never declares activity-only evidence Live', () => {
    expect(
      resolveExecutionPresence(
        {
          status: 'running',
          lastActivityAt: 10_000,
          sessionLastSeenAt: 10_000,
        },
        10_000
      )
    ).toMatchObject({ state: 'recent', basis: 'activity', expiresAt: null })
  })
  it('shows new server activity separately when a prior native lease has expired', () => {
    expect(
      resolveExecutionPresence(
        {
          status: 'running',
          lastActivityAt: 10_000,
          sessionLastSeenAt: 10_000,
          lastServerActivityAt: 11_000,
          leaseObservedAt: 10_000,
        },
        11_001
      )
    ).toMatchObject({ state: 'recent', basis: 'activity', expiresAt: null })
  })
  it('keeps a four-hour worker live with a fresh lease and expires a crashed worker', () => {
    const execution = {
      status: 'running' as const,
      lastActivityAt: 1,
      sessionLastSeenAt: 14_400,
      leaseObservedAt: 14_400,
    }
    expect(resolveExecutionPresence(execution, 14_490).state).toBe('live')
    expect(resolveExecutionPresence(execution, 14_491).state).toBe('recent')
    expect(resolveExecutionPresence(execution, 16_201).state).toBe('stale')
  })
})

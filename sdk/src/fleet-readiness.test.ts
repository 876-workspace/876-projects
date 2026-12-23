import { describe, expect, it } from 'vitest'
import {
  fleetAccountReadiness,
  fleetReadyNow,
  forecastExhaustAt,
  usageLimitStatus,
} from './fleet-readiness.js'
import type { FleetAccount } from './machines.js'
import type { AgentRouteHealth } from './route-health.js'
import { USAGE_FRESH_SECONDS, type UsageLimitReading } from './usage-ledger.js'

const NOW = 1_000_000

function reading(change: Partial<UsageLimitReading> = {}): UsageLimitReading {
  return {
    harnessKey: 'claude',
    accountRef: 'ref_a',
    bucket: 'claude',
    windowKind: 'five_hour',
    windowMinutes: 300,
    scope: 'account',
    rawId: null,
    scopeModel: null,
    unit: 'percent',
    used: null,
    limit: null,
    usedPercent: 40,
    state: 'available',
    provenance: 'reader',
    confidence: 'high',
    resetsAt: NOW + 3600,
    resetsIn: 3600,
    observedAt: NOW - 60,
    observedOnMachineId: 'machine',
    ...change,
  }
}

function account(change: Partial<FleetAccount> = {}): FleetAccount {
  return {
    accountRef: 'ref_a',
    label: 'Claude A',
    providerKey: 'anthropic',
    kind: 'subscription',
    status: 'active',
    machines: [],
    tightestWindow: null,
    suspendedModels: [],
    stale: false,
    nextAvailableAt: null,
    windows: [reading()],
    ...change,
  } as FleetAccount
}

function route(change: Partial<AgentRouteHealth> = {}): AgentRouteHealth {
  return {
    id: 'route_1',
    scopeKey: 'scope',
    harnessKey: 'claude',
    accountRef: 'ref_a',
    model: null,
    bucket: null,
    status: 'suspended',
    reason: 'auth',
    resetAt: null,
    detail: 'Please run /login',
    observedAt: NOW - 30,
    observedByExecutionId: null,
    createdAt: NOW - 30,
    updatedAt: NOW - 30,
    ...change,
  }
}

describe('usageLimitStatus', () => {
  it('gives one status per limit', () => {
    expect(usageLimitStatus(reading(), NOW).status).toBe('ok')
    expect(usageLimitStatus(reading({ usedPercent: 100 }), NOW).status).toBe(
      'limit-reached'
    )
    expect(
      usageLimitStatus(reading({ state: 'exhausted', usedPercent: 80 }), NOW)
        .status
    ).toBe('limit-reached')
  })

  it('never calls a used-up limit available, and says when it probably reset', () => {
    const passed = reading({ usedPercent: 100, resetsAt: NOW - 10 })
    expect(usageLimitStatus(passed, NOW).status).toBe('probably-reset')
    const stalePassed = reading({
      observedAt: NOW - USAGE_FRESH_SECONDS - 1,
      resetsAt: NOW - 10,
    })
    expect(usageLimitStatus(stalePassed, NOW).status).toBe('probably-reset')
    const readBefore = reading({
      usedPercent: 60,
      observedAt: NOW - 300,
      resetsAt: NOW - 10,
    })
    expect(usageLimitStatus(readBefore, NOW).status).toBe('probably-reset')
  })

  it('uses the one freshness rule', () => {
    expect(
      usageLimitStatus(reading({ observedAt: NOW - USAGE_FRESH_SECONDS }), NOW)
        .status
    ).toBe('ok')
    expect(
      usageLimitStatus(
        reading({ observedAt: NOW - USAGE_FRESH_SECONDS - 1 }),
        NOW
      ).status
    ).toBe('old')
  })

  it('reports a failed read, and keeps the reason when another status wins', () => {
    const failed = reading({
      unreadableReason: 'reader-failed',
      unreadableAt: NOW - 30,
    })
    expect(usageLimitStatus(failed, NOW)).toMatchObject({
      status: 'read-failed',
      readProblem: 'reader-failed',
    })
    expect(
      usageLimitStatus({ ...failed, usedPercent: 100 }, NOW)
    ).toMatchObject({ status: 'limit-reached', readProblem: 'reader-failed' })
  })
})

describe('forecastExhaustAt', () => {
  const windowStart = NOW + 3600 - 300 * 60

  it('projects the current pace to 100%', () => {
    // 20% to 40% over an hour: 60 more points at 20/hour runs out in 3 hours,
    // which is after the reset an hour from now, so the limit lasts.
    const slow = reading({ usedPercent: 40, observedAt: NOW })
    expect(forecastExhaustAt(slow, [[NOW - 3600, 20]], NOW)).toBeNull()
    // 10% to 70% over an hour: 30 more points at 60/hour is 30 minutes.
    const fast = reading({ usedPercent: 70, observedAt: NOW })
    expect(forecastExhaustAt(fast, [[NOW - 3600, 10]], NOW)).toBe(NOW + 1800)
  })

  it('needs half an hour of history inside the window', () => {
    const value = reading({ usedPercent: 70, observedAt: NOW })
    expect(forecastExhaustAt(value, [[NOW - 600, 10]], NOW)).toBeNull()
    expect(forecastExhaustAt(value, [[windowStart - 10, 0]], NOW)).toBeNull()
  })

  it('says nothing for a used-up limit or one with no reset', () => {
    expect(
      forecastExhaustAt(reading({ usedPercent: 100 }), [[NOW - 3600, 10]], NOW)
    ).toBeNull()
    expect(
      forecastExhaustAt(reading({ resetsAt: null }), [[NOW - 3600, 10]], NOW)
    ).toBeNull()
  })
})

describe('fleetAccountReadiness', () => {
  it('is ready with a fresh reading under every account limit', () => {
    expect(fleetAccountReadiness(account(), [], NOW)).toMatchObject({
      state: 'ready',
      observedAt: NOW - 60,
    })
  })

  it('opens when the last account-wide limit resets', () => {
    const value = account({
      windows: [
        reading({ usedPercent: 100, resetsAt: NOW + 600 }),
        reading({
          windowKind: 'seven_day',
          usedPercent: 100,
          resetsAt: NOW + 7200,
        }),
      ],
    })
    expect(fleetAccountReadiness(value, [], NOW)).toMatchObject({
      state: 'limit-reached',
      opensAt: NOW + 7200,
    })
  })

  it('does not block the account on a used-up model limit', () => {
    const value = account({
      windows: [
        reading(),
        reading({ scopeModel: 'claude-opus-5-5', usedPercent: 100 }),
      ],
    })
    expect(fleetAccountReadiness(value, [], NOW).state).toBe('ready')
  })

  it('marks an account out for an exhausted daily USD window until its reset', () => {
    const value = account({
      windows: [
        reading({
          bucket: 'vercel-gateway',
          windowKind: 'daily',
          windowMinutes: 1440,
          unit: 'usd',
          used: 1,
          limit: 1,
          usedPercent: 100,
          state: 'exhausted',
          resetsAt: NOW + 1800,
        }),
      ],
    })
    expect(fleetAccountReadiness(value, [], NOW)).toMatchObject({
      state: 'limit-reached',
      opensAt: NOW + 1800,
    })
  })

  it('is signed out when a route refused for auth or every read needs a sign-in', () => {
    expect(fleetAccountReadiness(account(), [route()], NOW)).toMatchObject({
      state: 'signed-out',
      detail: 'Please run /login',
    })
    const value = account({
      windows: [
        reading({ unreadableReason: 'auth-required', unreadableAt: NOW }),
      ],
    })
    expect(fleetAccountReadiness(value, [], NOW).state).toBe('signed-out')
  })

  describe.each([
    ['the account', null],
    ['one install', 'install:mch_a:~/.x'],
  ])('a refusal of %s', (_name, bucket) => {
    it.each([
      ['has no reading after it', null, 'signed-out'],
      ['is newer than the last good reading', 90, 'signed-out'],
      ['is as old as the last good reading', 100, 'signed-out'],
      ['is older than the last good reading', 101, 'ready'],
    ])('%s', (_case, lastGoodAt, state) => {
      const at = (time: number) => NOW - 200 + time
      const value = account({
        windows:
          lastGoodAt === null
            ? [
                reading({
                  observedAt: at(90),
                  unreadableReason: 'reader-failed',
                  unreadableAt: at(150),
                }),
              ]
            : [reading({ observedAt: at(lastGoodAt) })],
      })
      const refusal = route({ bucket, observedAt: at(100) })
      expect(fleetAccountReadiness(value, [refusal], NOW).state).toBe(state)
    })
  })

  it('counts a reading taken after the last failed read as good', () => {
    const value = account({
      windows: [
        reading({
          observedAt: NOW - 10,
          unreadableReason: 'auth-required',
          unreadableAt: NOW - 20,
        }),
      ],
    })
    expect(fleetAccountReadiness(value, [route()], NOW).state).toBe('ready')
  })

  it('stays signed out when every window needed a sign-in after its reading', () => {
    const value = account({
      windows: ['five_hour', 'weekly'].map((windowKind) =>
        reading({
          windowKind,
          observedAt: NOW - 60,
          unreadableReason: 'auth-required',
          unreadableAt: NOW - 10,
        })
      ),
    })
    expect(
      fleetAccountReadiness(value, [route({ observedAt: NOW - 120 })], NOW)
        .state
    ).toBe('signed-out')
  })

  it('separates never read, not read lately and paused', () => {
    expect(fleetAccountReadiness(account({ windows: [] }), [], NOW).state).toBe(
      'no-reading'
    )
    expect(
      fleetAccountReadiness(account({ kind: 'api', windows: [] }), [], NOW)
        .state
    ).toBe('ready')
    expect(
      fleetAccountReadiness(
        account({
          windows: [reading({ observedAt: NOW - USAGE_FRESH_SECONDS - 5 })],
        }),
        [],
        NOW
      ).state
    ).toBe('not-read')
    expect(
      fleetAccountReadiness(account({ status: 'disabled' }), [route()], NOW)
        .state
    ).toBe('paused')
  })
})

describe('fleetReadyNow', () => {
  it('counts an account as ready again once it reads after a refusal', () => {
    const accounts = [account({ windows: [reading({ observedAt: NOW - 5 })] })]
    expect(
      fleetReadyNow({ accounts, suspendedRoutes: [route()] }, NOW)[0]
    ).toMatchObject({ readyOn: ['Claude A'], attention: [] })
  })

  it('groups by harness, with the soonest account to open when none is ready', () => {
    const groups = fleetReadyNow(
      {
        suspendedRoutes: [],
        accounts: [
          account({ label: 'Claude B', accountRef: 'ref_b' }),
          account({
            label: 'Claude A',
            windows: [reading({ usedPercent: 100, resetsAt: NOW + 900 })],
          }),
          account({
            label: 'Codex 1',
            accountRef: 'ref_c',
            providerKey: 'openai',
            windows: [
              reading({
                harnessKey: 'codex',
                usedPercent: 100,
                resetsAt: NOW + 1200,
              }),
            ],
          }),
          account({
            label: 'Codex 2',
            accountRef: 'ref_d',
            providerKey: 'openai',
            windows: [
              reading({
                harnessKey: 'codex',
                usedPercent: 100,
                resetsAt: NOW + 600,
              }),
            ],
          }),
          account({
            label: 'Codex 3',
            accountRef: 'ref_e',
            providerKey: 'openai',
            windows: [],
          }),
          account({ label: 'Paused', status: 'disabled' }),
        ],
      },
      NOW
    )
    expect(groups).toEqual([
      {
        harnessKey: 'claude',
        readyOn: ['Claude B'],
        next: { account: 'Claude A', at: NOW + 900 },
        attention: [],
      },
      {
        harnessKey: 'codex',
        readyOn: [],
        next: { account: 'Codex 2', at: NOW + 600 },
        attention: ['Codex 3'],
      },
    ])
  })
})

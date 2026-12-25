import { describe, expect, it } from 'vitest'
import {
  settleUsageSummary,
  summarizeUsage,
  usedTone,
} from './usage-summary.js'
import type { FleetAccount } from './machines.js'
import type { UsageLimitReading } from './usage-ledger.js'

// Thursday 2026-12-10 15:00:00 UTC.
const NOW = Date.UTC(2026, 11, 10, 15, 0, 0) / 1000

function reading(
  overrides: Partial<UsageLimitReading> = {}
): UsageLimitReading {
  return {
    harnessKey: 'claude',
    accountRef: 'acct_1',
    bucket: 'subscription',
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
    resetsAt: null,
    resetsIn: null,
    observedAt: NOW - 60,
    observedOnMachineId: 'machine_1',
    ...overrides,
  }
}

function account(overrides: Partial<FleetAccount> = {}): FleetAccount {
  return {
    accountRef: 'acct_1',
    label: 'claude2',
    providerKey: 'anthropic',
    kind: 'subscription',
    status: 'active',
    machines: ['machine_1'],
    installs: [
      {
        machineId: 'machine_1',
        harnessKey: 'claude',
        configLocation: '~/.claude',
      },
    ],
    tightestWindow: null,
    suspendedModels: [],
    stale: false,
    nextAvailableAt: null,
    windows: [reading()],
    ...overrides,
  } as FleetAccount
}

const codex = (overrides: Partial<FleetAccount> = {}) =>
  account({
    accountRef: 'acct_2',
    label: 'codex',
    providerKey: 'openai',
    installs: [
      {
        machineId: 'machine_1',
        harnessKey: 'codex',
        configLocation: '~/.codex',
      },
    ],
    windows: [
      reading({ accountRef: 'acct_2', harnessKey: 'codex', usedPercent: 20 }),
    ],
    ...overrides,
  })

describe('summarizeUsage', () => {
  it('says so when there are no accounts', () => {
    const summary = summarizeUsage([], NOW, 'UTC')
    expect(summary.ring).toMatchObject({ percent: null, tone: 'neutral' })
    expect(summary.headline).toBe('No AI accounts connected.')
  })

  describe('tools without usage limits', () => {
    const openCode = (machineId: string) =>
      account({
        accountRef: `opencode_${machineId}`,
        label: 'OpenCode',
        providerKey: 'opencode',
        kind: 'install',
        machines: [machineId],
        installs: [
          {
            machineId,
            harnessKey: 'opencode',
            configLocation: '~/.local/share/opencode',
          },
        ],
        windows: [],
      })

    it('shows OpenCode once, last, and takes the ring from an account with limits', () => {
      const summary = summarizeUsage(
        [openCode('machine_2'), account(), openCode('machine_1')],
        NOW,
        'UTC'
      )
      expect(summary.accounts).toHaveLength(2)
      expect(summary.accounts[0]).toMatchObject({
        name: 'claude2',
        unlimited: false,
      })
      expect(summary.accounts[1]).toEqual({
        accountRef: 'opencode_machine_1',
        name: 'OpenCode',
        providerKey: 'opencode',
        harnessKey: 'opencode',
        productName: 'OpenCode',
        planName: null,
        worstPercent: null,
        limits: [],
        unavailable: null,
        unlimited: true,
      })
      expect(summary.ring).toMatchObject({
        percent: 40,
        providerKey: 'anthropic',
      })
      expect(summary.counts).toEqual({ read: 1, total: 1 })
    })

    it('has an empty ring when OpenCode is all there is', () => {
      const summary = summarizeUsage([openCode('machine_1')], NOW, 'UTC')
      expect(summary.ring.percent).toBeNull()
      expect(summary.accounts).toHaveLength(1)
      expect(summary.accounts[0]?.unlimited).toBe(true)
    })
  })

  it('falls back to the most-used older reading and says its age', () => {
    const old = account({
      windows: [reading({ observedAt: NOW - 3600 })],
    })
    const summary = summarizeUsage([old], NOW, 'UTC')
    expect(summary.ring).toMatchObject({
      percent: 40,
      old: true,
      readAt: NOW - 3600,
      label: 'Usage: Claude current session limit 40% used, read 1 hour ago',
    })
    expect(summary.headline).toBe('No recent usage readings.')
    expect(summary.accounts[0]?.limits[0]?.status).toBe('stale')
  })

  it('counts the accounts that were read, without paused ones', () => {
    const as = (accountRef: string, state?: string) =>
      account({
        accountRef,
        ...(state ? { readiness: { state } as FleetAccount['readiness'] } : {}),
      })
    const summary = summarizeUsage(
      [as('a'), as('b', 'signed-out'), as('c', 'not-read'), as('d', 'paused')],
      NOW,
      'UTC'
    )
    expect(summary.counts).toEqual({ read: 1, total: 3 })
  })

  it('marks a fresh reading as not old', () => {
    expect(summarizeUsage([account()], NOW, 'UTC').ring).toMatchObject({
      percent: 40,
      old: false,
      readAt: NOW - 60,
    })
  })

  it('never falls back to a limit that has reset', () => {
    const summary = summarizeUsage(
      [
        account({
          windows: [reading({ observedAt: NOW - 3600, resetsAt: NOW - 1 })],
        }),
      ],
      NOW,
      'UTC'
    )
    expect(summary.ring).toMatchObject({ percent: null, old: false })
    expect(summary.ring.label).toBe('Usage: no recent readings')
  })

  it.each([
    ['not-read', 40],
    ['signed-out', null],
    ['paused', null],
  ] as const)('gives an old ring to a %s account: %s', (state, percent) => {
    const summary = summarizeUsage(
      [
        account({
          windows: [reading({ observedAt: NOW - 3600 })],
          readiness: { state } as FleetAccount['readiness'],
        }),
      ],
      NOW,
      'UTC'
    )
    expect(summary.ring.percent).toBe(percent)
  })

  it('rings a Grok account by its weekly limit, reset and plan', () => {
    const resetsAt = Date.UTC(2026, 11, 17, 17, 34, 23) / 1000
    const summary = summarizeUsage(
      [
        account({
          accountRef: 'grok_1',
          label: 'Grok',
          providerKey: 'xai',
          planLabel: 'SuperGrok',
          installs: [
            {
              machineId: 'machine_1',
              harnessKey: 'grok',
              configLocation: '~/.grok',
            },
          ],
          windows: [
            reading({
              accountRef: 'grok_1',
              harnessKey: 'grok',
              bucket: 'grok',
              windowKind: 'weekly',
              windowMinutes: 10080,
              usedPercent: 20,
              resetsAt,
              rawId: 'grok-weekly',
            }),
          ],
        }),
      ],
      NOW,
      'UTC'
    )
    expect(summary.accounts[0]).toMatchObject({
      productName: 'Grok',
      planName: 'SuperGrok',
      providerKey: 'xai',
      harnessKey: 'grok',
    })
    expect(summary.ring).toMatchObject({
      percent: 20,
      providerKey: 'xai',
      accountRef: 'grok_1',
      label: 'Usage: Grok weekly limit 20% used',
    })
    expect(summary.accounts[0]?.limits[0]?.resetsAt).toBe(resetsAt)
  })

  it('reads on track when the worst limit is under 70%', () => {
    const summary = summarizeUsage([account()], NOW, 'UTC')
    expect(summary.ring).toMatchObject({ percent: 40, tone: 'neutral' })
    expect(summary.headline).toBe(
      'On track. All accounts should reach their resets.'
    )
  })

  it('names the worst account and its reset when it is high but on pace', () => {
    const resetsAt = Date.UTC(2026, 11, 10, 18, 0, 0) / 1000
    const summary = summarizeUsage(
      [account({ windows: [reading({ usedPercent: 85, resetsAt })] })],
      NOW,
      'UTC'
    )
    expect(summary.ring).toMatchObject({
      percent: 85,
      tone: 'warning',
      providerKey: 'anthropic',
    })
    expect(summary.ring.label).toBe(
      'Usage: Claude current session limit 85% used'
    )
    expect(summary.headline).toBe(
      'On track. Claude should reach its 6:00 PM reset with room to spare.'
    )
  })

  it('forecasts a run-out and summarises the others', () => {
    const resetsAt = NOW + 4 * 3600
    const history = [
      {
        harnessKey: 'codex',
        bucket: 'subscription',
        windowKind: 'five_hour',
        scopeModel: null,
        points: [
          [NOW - 3600, 50],
          [NOW - 60, 92],
        ] as [number, number | null][],
      },
    ]
    const hot = codex({
      windows: [
        reading({
          accountRef: 'acct_2',
          harnessKey: 'codex',
          usedPercent: 92,
          resetsAt,
        }),
      ],
      history,
    })
    const summary = summarizeUsage([account(), hot], NOW, 'UTC')
    expect(summary.ring).toMatchObject({
      percent: 92,
      tone: 'negative',
      providerKey: 'openai',
    })
    expect(summary.headline).toMatch(
      /^Codex runs out in about \d+ min at this pace\. Claude is on track\.$/
    )
    expect(summary.accounts[0]?.accountRef).toBe('acct_2')
    expect(summary.accounts[0]?.limits[0]?.runsOutAt).not.toBeNull()
  })

  it('counts an exhausted limit as 100', () => {
    const summary = summarizeUsage(
      [
        codex({
          windows: [
            reading({
              accountRef: 'acct_2',
              harnessKey: 'codex',
              state: 'exhausted',
              usedPercent: null,
              resetsAt: NOW + 3 * 3600,
            }),
          ],
        }),
      ],
      NOW,
      'UTC'
    )
    expect(summary.ring).toMatchObject({ percent: 100, tone: 'negative' })
    expect(summary.headline).toBe('Codex limit reached. Resets in 3 h.')
  })

  it('keeps stale readings out of the ring', () => {
    const stale = account({
      windows: [
        reading({ usedPercent: 99, observedAt: NOW - 3600 }),
        reading({ windowKind: 'weekly', usedPercent: 10 }),
      ],
    })
    const summary = summarizeUsage([stale], NOW, 'UTC')
    expect(summary.ring.percent).toBe(10)
  })

  it('titles Anthropic five-hour as the current session and orders limits', () => {
    const summary = summarizeUsage(
      [
        account({
          windows: [
            reading({
              scopeModel: 'Opus',
              windowKind: 'weekly_model',
              usedPercent: 3,
            }),
            reading({ windowKind: 'weekly', usedPercent: 12 }),
            reading({ usedPercent: 85 }),
          ],
        }),
        codex(),
      ],
      NOW,
      'UTC'
    )
    const claude = summary.accounts.find(
      (entry) => entry.providerKey === 'anthropic'
    )
    expect(claude?.limits.map((limit) => limit.title)).toEqual([
      'Current session',
      'Weekly',
      'Opus weekly',
    ])
    expect(
      summary.accounts
        .find((entry) => entry.providerKey === 'openai')
        ?.limits.map((limit) => limit.title)
    ).toEqual(['5-hour'])
    expect(summary.ring.percent).toBe(85)
  })

  it('lists unavailable accounts last', () => {
    const out = account({
      accountRef: 'acct_3',
      label: 'agy',
      windows: [],
      status: 'active',
    })
    const summary = summarizeUsage([out, account()], NOW, 'UTC')
    expect(summary.accounts.map((entry) => entry.accountRef)).toEqual([
      'acct_1',
      'acct_3',
    ])
    expect(summary.accounts[1]?.unavailable).toEqual({
      reason: 'No reading yet',
    })
  })

  it('tones by use', () => {
    expect(usedTone(null)).toBe('neutral')
    expect(usedTone(70)).toBe('warning')
    expect(usedTone(91)).toBe('negative')
  })
})

describe('an account read from the Vercel AI Gateway', () => {
  const row = (overrides: Partial<UsageLimitReading>) =>
    reading({
      harnessKey: 'codex',
      accountRef: 'acct_gateway',
      bucket: 'vercel-gateway',
      unit: 'usd',
      usedPercent: null,
      ...overrides,
    })

  const gateway = account({
    accountRef: 'acct_gateway',
    label: 'deepseek',
    providerKey: 'openai',
    installs: [
      {
        machineId: 'machine_1',
        harnessKey: 'codex',
        configLocation: '~/.codex-deepseek',
      },
    ],
    windows: [
      row({
        rawId: 'vercel-gateway:window',
        used: 0,
        limit: 1,
        usedPercent: 0,
      }),
      row({
        rawId: 'vercel-gateway:pass',
        bucket: 'vercel-gateway:pass',
        windowKind: 'monthly',
        windowMinutes: null,
        used: 0.4394721456,
        limit: 5,
        usedPercent: 8.789442912,
      }),
      row({
        rawId: 'vercel-gateway:balance',
        bucket: 'vercel-gateway:balance',
        windowKind: 'balance',
        windowMinutes: null,
        limit: 0,
      }),
      row({
        rawId: 'vercel-gateway:total',
        bucket: 'vercel-gateway:total',
        windowKind: 'total_used',
        windowMinutes: null,
        used: 0.4394721456,
      }),
    ],
  })

  it('is named for the gateway and rings its monthly limit', () => {
    const summary = summarizeUsage([gateway], NOW, 'UTC')
    expect(summary.accounts[0]).toMatchObject({
      name: 'deepseek',
      providerKey: 'vercel',
      harnessKey: null,
      productName: 'Vercel AI Gateway',
    })
    expect(summary.ring).toMatchObject({
      percent: 9,
      providerKey: 'vercel',
      label: 'Usage: Vercel AI Gateway monthly limit 9% used',
    })
  })

  it('is a different product from a Codex account', () => {
    const summary = summarizeUsage([gateway, codex()], NOW, 'UTC')
    expect(summary.accounts.map((entry) => entry.productName).sort()).toEqual([
      'Codex',
      'Vercel AI Gateway',
    ])
  })
})

describe('settleUsageSummary', () => {
  const RESET = NOW + 600
  const stored = () =>
    summarizeUsage(
      [
        account({ windows: [reading({ usedPercent: 85, resetsAt: RESET })] }),
        codex(),
      ],
      NOW,
      'UTC'
    )

  it('leaves a summary alone before a reset', () => {
    const summary = stored()
    expect(settleUsageSummary(summary, RESET - 1)).toBe(summary)
  })

  it.each([
    ['at', RESET],
    ['after', RESET + 3600],
  ])('drops the percentage %s the reset', (_when, now) => {
    const summary = settleUsageSummary(stored(), now)
    const claude = summary.accounts.find((entry) => entry.name === 'claude2')
    expect(claude?.worstPercent).toBeNull()
    expect(claude?.limits[0]).toMatchObject({
      usedPercent: null,
      tone: 'neutral',
      runsOutAt: null,
      status: 'stale',
    })
    expect(summary.ring).toMatchObject({
      percent: 20,
      providerKey: 'openai',
    })
    expect(summary.accounts.map((entry) => entry.name)).toEqual([
      'codex',
      'claude2',
    ])
    expect(summary.counts).toEqual({ read: 1, total: 2 })
    expect(summary.headline).toBe('Codex is at 20% of its 5-hour limit.')
  })

  it('has no percentage once every limit has reset', () => {
    const summary = settleUsageSummary(
      summarizeUsage(
        [account({ windows: [reading({ resetsAt: RESET })] })],
        NOW,
        'UTC'
      ),
      RESET
    )
    expect(summary.ring).toMatchObject({ percent: null, old: false })
    expect(summary.headline).toBe('No recent usage readings.')
  })

  it('keeps the age of an older ring current', () => {
    const summary = summarizeUsage(
      [account({ windows: [reading({ observedAt: NOW - 3600 })] })],
      NOW,
      'UTC'
    )
    expect(settleUsageSummary(summary, NOW + 3600).ring.label).toContain(
      'read 2 hours ago'
    )
  })
})

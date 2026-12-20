import { describe, expect, it } from 'vitest'
import {
  decimalDifference,
  formatLimitQuantity,
  formatUsdAmount,
  gatewayUsageCard,
  gatewayWindowTitle,
  quotaCheckIn,
  summarizeUsage,
  type FleetAccount,
  type UsageLimitReading,
} from './contracts.js'

const NOW = Math.floor(Date.parse('2026-12-19T20:00:00Z') / 1000)
const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000)

function reading(overrides: Partial<UsageLimitReading>): UsageLimitReading {
  return {
    harnessKey: 'codex',
    accountRef: 'acct_gateway',
    bucket: 'vercel-gateway',
    windowKind: 'five_hour',
    windowMinutes: 300,
    scope: 'account',
    rawId: 'vercel-gateway:window',
    scopeModel: null,
    unit: 'usd',
    used: 0.0548203608,
    limit: 1,
    usedPercent: 5.48203608,
    state: 'available',
    provenance: 'reader',
    confidence: 'high',
    resetsAt: sec('2026-12-20T00:02:50.423Z'),
    resetsIn: null,
    observedAt: NOW - 120,
    observedOnMachineId: 'm_1',
    ...overrides,
  }
}

/** The live response of 2026-12-20, as the reader stores it. */
const LIVE: UsageLimitReading[] = [
  reading({}),
  reading({
    bucket: 'vercel-gateway:pass',
    windowKind: 'monthly',
    windowMinutes: null,
    rawId: 'vercel-gateway:pass',
    used: 0.0548203608,
    limit: 5,
    usedPercent: 1.096407216,
    resetsAt: sec('2027-01-19T08:00:00.000Z'),
  }),
  reading({
    bucket: 'vercel-gateway:balance',
    windowKind: 'balance',
    windowMinutes: null,
    rawId: 'vercel-gateway:balance',
    used: null,
    limit: 0,
    usedPercent: null,
    resetsAt: null,
  }),
  reading({
    bucket: 'vercel-gateway:total',
    windowKind: 'total_used',
    windowMinutes: null,
    rawId: 'vercel-gateway:total',
    used: 0.0548203608,
    limit: null,
    usedPercent: null,
    resetsAt: null,
  }),
]

const account = (windows: UsageLimitReading[], label = 'deepseek') =>
  ({ windows, label, displayName: null }) as Pick<FleetAccount, 'windows' | 'label' | 'displayName'>

describe('gatewayUsageCard', () => {
  it('shows the live response as four separate rows, never combined', () => {
    const card = gatewayUsageCard(account(LIVE), NOW)!
    expect(card).toMatchObject({
      title: 'Vercel AI Gateway',
      accountName: 'deepseek',
      label: 'Token Pass',
      state: 'available',
      syncedAt: NOW - 120,
    })
    expect(card.rows.map((row) => row.title)).toEqual([
      '5-hour usage',
      'Monthly allowance',
      'Gateway credit balance',
      'Total reported usage',
    ])
    const [window, monthly, balance, total] = card.rows
    expect(window).toMatchObject({ usedPercent: 5.48203608, used: 0.0548203608, limit: 1, status: 'fresh', exhausted: false })
    expect(window!.remaining).toBeCloseTo(0.9451796392, 12)
    expect(monthly).toMatchObject({ usedPercent: 1.096407216, limit: 5, resetsAt: sec('2027-01-19T08:00:00.000Z') })
    expect(monthly!.remaining).toBeCloseTo(4.9451796392, 12)
    expect(balance).toMatchObject({ remaining: 0, usedPercent: null, resetsAt: null })
    expect(total).toMatchObject({ used: 0.0548203608, limit: null, remaining: null, usedPercent: null })
  })

  it('names the window from its length', () => {
    expect(gatewayWindowTitle(300)).toBe('5-hour usage')
    expect(gatewayWindowTitle(1440)).toBe('24-hour usage')
    expect(gatewayWindowTitle(240)).toBe('240-minute usage')
    expect(gatewayWindowTitle(60)).toBe('60-minute usage')
    expect(gatewayWindowTitle(null)).toBe('Window usage')
    const card = gatewayUsageCard(account([reading({ windowKind: 'unknown', windowMinutes: null })]), NOW)!
    expect(card.rows[0]!.title).toBe('Window usage')
  })

  it('shows only the balance rows, labelled AI Gateway credits, without a pass', () => {
    const card = gatewayUsageCard(account(LIVE.slice(2)), NOW)!
    expect(card.label).toBe('AI Gateway credits')
    expect(card.rows.map((row) => row.kind)).toEqual(['balance', 'total'])
    expect(card.state).toBe('available')
  })

  it('marks a row whose reset has passed as needing verification and keeps its last values', () => {
    const later = sec('2026-12-20T00:05:00Z')
    const card = gatewayUsageCard(account(LIVE), later)!
    expect(card.state).toBe('needs-verification')
    expect(card.rows[0]).toMatchObject({ status: 'needs-verification', used: 0.0548203608, exhausted: false })
    expect(card.rows[1]!.status).not.toBe('needs-verification')
  })

  it('does not treat a spent window as reopened after its reset passes', () => {
    const spent = reading({ state: 'exhausted', used: 1, usedPercent: 100 })
    expect(gatewayUsageCard(account([spent]), NOW)!).toMatchObject({ state: 'exhausted' })
    const past = gatewayUsageCard(account([spent]), sec('2026-12-20T00:05:00Z'))!
    expect(past.state).toBe('needs-verification')
    expect(past.rows[0]).toMatchObject({ exhausted: false, status: 'needs-verification' })
  })

  it('keeps a failed read\'s last rows with their age and reason', () => {
    const failed = LIVE.map((row) => ({ ...row, unreadableReason: 'reader-failed' as const, unreadableAt: NOW }))
    const card = gatewayUsageCard(account(failed), NOW)!
    expect(card.state).toBe('unreadable')
    expect(card.syncedAt).toBe(NOW - 120)
    expect(card.rows.every((row) => row.status === 'unreadable' && row.observedAt === NOW - 120)).toBe(true)
  })

  it('is null for an account with no gateway rows and lists each account separately in the summary', () => {
    expect(gatewayUsageCard(account([reading({ rawId: null })]), NOW)).toBeNull()
  })
})

describe('summarizeUsage', () => {
  it('attaches one card per gateway account', () => {
    const fleetAccount = (accountRef: string, label: string) =>
      ({
        accountRef,
        label,
        displayName: null,
        providerKey: 'openai',
        planLabel: 'Token Pass',
        installs: [{ harnessKey: 'codex' }],
        windows: LIVE.map((row) => ({ ...row, accountRef })),
        readiness: { state: 'ready' },
      }) as unknown as FleetAccount
    const summary = summarizeUsage([fleetAccount('acct_a', 'one'), fleetAccount('acct_b', 'two')], NOW)
    expect(summary.accounts.map((entry) => entry.gateway?.accountName).sort()).toEqual(['one', 'two'])
  })
})

describe('fleet check-in', () => {
  it('lists each gateway account separately with dollar amounts for the rows with no percent', () => {
    const fleetAccount = (accountRef: string, label: string) =>
      ({
        accountRef, label, displayName: null, providerKey: 'openai', status: 'active', plan: null,
        installs: [{ harnessKey: 'codex' }], windows: LIVE.map((row) => ({ ...row, accountRef })),
      }) as unknown as FleetAccount
    const checkIn = quotaCheckIn([fleetAccount('acct_a', 'one'), fleetAccount('acct_b', 'two')], NOW)
    expect(checkIn.accounts.map((entry) => entry.accountRef)).toEqual(['acct_a', 'acct_b'])
    for (const entry of checkIn.accounts) {
      expect(entry.windowLines).toHaveLength(4)
      expect(entry.windowLines.join('\n')).toContain('$0.0000 credit balance in vercel-gateway:balance/balance')
      expect(entry.windowLines.join('\n')).toContain('$0.0548 reported in vercel-gateway:total/total_used')
      expect(entry.windowLines.join('\n')).not.toContain('remaining unknown')
    }
  })
})

describe('USD formatting', () => {
  it('shows four decimals under $1 and two from $1 up', () => {
    expect(formatUsdAmount(0.0548203608)).toBe('$0.0548')
    expect(formatUsdAmount(0)).toBe('$0.0000')
    expect(formatUsdAmount(0.99996)).toBe('$1.0000')
    expect(formatUsdAmount(1)).toBe('$1.00')
    expect(formatUsdAmount(4.9451796392)).toBe('$4.95')
  })

  it('describes the balance and total rows', () => {
    expect(formatLimitQuantity({ unit: 'usd', windowKind: 'balance', used: null, limit: 0, usedPercent: null, resetsAt: null })).toBe('$0.0000 credit balance')
    expect(formatLimitQuantity({ unit: 'usd', windowKind: 'total_used', used: 0.0548203608, limit: null, usedPercent: null, resetsAt: null })).toBe('$0.0548 reported')
  })
})

describe('exact remaining amount', () => {
  it('subtracts decimals without float noise', () => {
    expect(5 - 4.99996).not.toBe(0.00004)
    expect(decimalDifference(5, 4.99996)).toBe(0.00004)
    expect(decimalDifference(1, 0.0548203608)).toBe(0.9451796392)
    expect(decimalDifference(0.3, 0.1)).toBe(0.2)
    expect(decimalDifference(1, 1e-7)).toBe(0.9999999)
    expect(decimalDifference(1, 2.5)).toBe(-1.5)
    expect(decimalDifference(Number.NaN, 1)).toBeNull()
  })

  it('shows the pass remaining exactly and keeps a tiny usage non-zero', () => {
    const pass = reading({ rawId: 'vercel-gateway:pass', bucket: 'vercel-gateway:pass', windowKind: 'monthly', windowMinutes: null, limit: 5, used: 4.99996, usedPercent: 99.9992 })
    const row = gatewayUsageCard(account([pass]), NOW)!.rows[0]!
    expect(row.remaining).toBe(0.00004)
    expect(formatLimitQuantity(pass)).toContain('$0.0000 of $5.00 pass left')

    const tiny = reading({ limit: 5, used: 0.000001, usedPercent: 0.00002 })
    const small = gatewayUsageCard(account([tiny]), NOW)!.rows[0]!
    expect(small.used).toBe(0.000001)
    expect(small.usedPercent).toBeGreaterThan(0)
    expect(small.remaining).toBe(4.999999)
  })
})

describe('partial allowance readings', () => {
  const partial = (overrides: Partial<UsageLimitReading>) =>
    gatewayUsageCard(account([reading({ used: null, limit: 1, usedPercent: null, ...overrides })]), NOW)!

  it('marks a window with a limit and no used amount unknown and the card needs verification', () => {
    const card = partial({})
    expect(card.rows[0]).toMatchObject({ unknown: true, usedPercent: null, remaining: null })
    expect(card.state).toBe('needs-verification')
  })

  it('marks a used amount without a limit unknown too, and a full reading not', () => {
    expect(partial({ used: 0.5, limit: null }).rows[0]!.unknown).toBe(true)
    const full = gatewayUsageCard(account([reading({})]), NOW)!
    expect(full.rows[0]!.unknown).toBe(false)
    expect(full.state).toBe('available')
  })

  it('keeps a spent allowance exhausted rather than unknown', () => {
    const card = partial({ state: 'exhausted', limit: null, used: null })
    expect(card.rows[0]!.unknown).toBe(false)
    expect(card.state).toBe('exhausted')
  })
})

describe('superseded readings', () => {
  it('keeps only the newest non-cleared reading of each kind', () => {
    const old = reading({ windowKind: 'five_hour', windowMinutes: 300, state: 'exhausted', used: 1, observedAt: NOW - 600 })
    const current = reading({ windowKind: 'daily', windowMinutes: 1440, observedAt: NOW - 60 })
    const card = gatewayUsageCard(account([old, current]), NOW)!
    expect(card.rows).toHaveLength(1)
    expect(card.rows[0]).toMatchObject({ title: '24-hour usage', exhausted: false })
    expect(card.state).toBe('available')
  })
})

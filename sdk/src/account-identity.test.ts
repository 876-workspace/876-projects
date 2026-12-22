import { describe, expect, it } from 'vitest'

import {
  accountRefResolver,
  findFleetAccount,
  mergeFleetAccounts,
  sameAccountRef,
} from './account-identity.js'
import type { FleetAccount } from './machines.js'
import type { UsageLimitReading } from './usage-ledger.js'

const NOW = 1_800_000_000
const FULL = `ffcf86c807cd${'a'.repeat(52)}`
const OTHER = `f023a03e3d43${'b'.repeat(52)}`
const SHORT = FULL.slice(0, 12)

const reading = (
  over: Partial<UsageLimitReading> = {}
): UsageLimitReading => ({
  harnessKey: 'claude',
  accountRef: FULL,
  bucket: 'claude',
  windowKind: 'five_hour',
  windowMinutes: 300,
  scope: 'account',
  rawId: null,
  scopeModel: null,
  unit: null,
  used: null,
  limit: null,
  state: 'available',
  provenance: 'reported',
  confidence: 'high',
  usedPercent: 10,
  resetsAt: NOW + 3600,
  resetsIn: 3600,
  observedAt: NOW - 30,
  observedOnMachineId: null,
  ...over,
})

const account = (over: Partial<FleetAccount> = {}): FleetAccount => ({
  accountRef: FULL,
  providerKey: 'anthropic',
  label: 'claude4',
  kind: 'subscription',
  status: 'active',
  machines: [],
  tightestWindow: null,
  suspendedModels: [],
  stale: true,
  nextAvailableAt: null,
  windows: [],
  ...over,
})

describe('account reference matching', () => {
  it('matches a 12-character reference to the one full reference it starts', () => {
    const resolve = accountRefResolver([
      { accountRef: FULL, providerKey: 'anthropic' },
      { accountRef: OTHER, providerKey: 'anthropic' },
    ])
    expect(resolve(SHORT, 'anthropic')).toBe(FULL)
    expect(resolve(SHORT)).toBe(FULL)
    expect(resolve(SHORT, 'openai')).toBe(SHORT)
    expect(resolve('claude4', 'anthropic')).toBe('claude4')
  })

  it('leaves a 12-character reference alone when two full references start with it', () => {
    const resolve = accountRefResolver([
      { accountRef: FULL, providerKey: 'anthropic' },
      { accountRef: `${SHORT}${'c'.repeat(52)}`, providerKey: 'anthropic' },
    ])
    expect(resolve(SHORT, 'anthropic')).toBe(SHORT)
  })

  it('compares two references without a list', () => {
    expect(sameAccountRef(SHORT, FULL)).toBe(true)
    expect(sameAccountRef(FULL, SHORT)).toBe(true)
    expect(sameAccountRef(FULL, OTHER)).toBe(false)
    expect(sameAccountRef(null, FULL)).toBe(false)
  })
})

describe('one row per account', () => {
  const reported = [
    account({ accountRef: OTHER }),
    account({
      accountRef: SHORT,
      planLabel: 'Claude Pro',
      machines: ['powerhouse'],
      stale: false,
      windows: [reading({ accountRef: SHORT, observedAt: NOW - 20 })],
    }),
    account({
      planLabel: 'Claude Pro',
      machines: ['hz-main'],
      stale: false,
      windows: [reading({ observedAt: NOW - 600, usedPercent: 4 })],
    }),
  ]

  it('joins the full, 12-character and empty entries of one account', () => {
    const merged = mergeFleetAccounts(reported, NOW)
    expect(merged).toHaveLength(1)
    expect(merged[0]).toMatchObject({
      accountRef: FULL,
      aliasRefs: [SHORT],
      machines: ['hz-main', 'powerhouse'],
      unlinkedInstalls: [{ accountRef: OTHER, machines: [] }],
    })
    expect(merged[0]!.windows).toEqual([
      expect.objectContaining({ accountRef: FULL, usedPercent: 10 }),
    ])
    expect(mergeFleetAccounts(merged, NOW)).toEqual(merged)
    for (const ref of [FULL, SHORT, OTHER])
      expect(findFleetAccount(merged, ref)).toBe(merged[0])
  })

  it('never joins two accounts with readings only because their labels match', () => {
    const merged = mergeFleetAccounts(
      [
        account({ planLabel: 'Claude Pro', windows: [reading()] }),
        account({
          accountRef: OTHER,
          planLabel: 'Claude Pro',
          windows: [reading({ accountRef: OTHER })],
        }),
      ],
      NOW
    )
    expect(merged.map((row) => row.accountRef)).toEqual([FULL, OTHER])
  })

  it('keeps two unread accounts with full references apart', () => {
    expect(
      mergeFleetAccounts(
        [account(), account({ accountRef: OTHER })],
        NOW
      )
    ).toHaveLength(2)
  })

  it('shows the installs of a tool without a sign-in identity once', () => {
    const install = (ref: string, machine: string) =>
      account({
        accountRef: ref,
        providerKey: 'opencode',
        label: 'OpenCode',
        kind: 'install',
        machines: [machine],
      })
    const merged = mergeFleetAccounts(
      [
        install(FULL, 'powerhouse'),
        install(OTHER, 'hz-main'),
        install('c'.repeat(64), 'foxy-boxy'),
      ],
      NOW
    )
    expect(merged).toHaveLength(1)
    expect(merged[0]!.machines).toEqual(['foxy-boxy', 'hz-main', 'powerhouse'])
    expect(merged[0]!.unlinkedInstalls).toBeUndefined()
  })

  it('never lets a failed read hide another fresh reading', () => {
    const [merged] = mergeFleetAccounts(
      [
        account({
          windows: [reading({ observedAt: NOW - 120, usedPercent: 40 })],
        }),
        account({
          accountRef: SHORT,
          windows: [
            reading({
              accountRef: SHORT,
              observedAt: NOW - 60,
              usedPercent: 41,
              unreadableReason: 'reader-failed',
              unreadableAt: NOW - 1,
            }),
          ],
        }),
      ],
      NOW
    )
    expect(merged!.windows).toHaveLength(1)
    expect(merged!.windows[0]).toMatchObject({ usedPercent: 40 })
    expect(merged!.windows[0]!.unreadableReason).toBeUndefined()
  })
})

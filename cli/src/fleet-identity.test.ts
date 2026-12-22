import {
  fleetStatusSchema,
  quotaCheckIn,
  type FleetStatus,
} from '@876/projects'
import { describe, expect, it } from 'vitest'

import { computeAccountRef } from '@876/projects/agent-daemon'
import { resolveAccountRefFromParts } from './daemon/accounts.js'
import { formatServerFleet } from './daemon/fleet-command.js'
import {
  activeQuotaRefusals,
  buildFleetContext,
  formatFleetContext,
} from './fleet-context.js'

const NOW = 1_800_000_000
const FULL = `ffcf86c807cd${'a'.repeat(52)}`
const SHORT = FULL.slice(0, 12)
const LEFTOVER = `f023a03e3d43${'b'.repeat(52)}`

const reading = (accountRef: string, observedAt: number) => ({
  harnessKey: 'claude',
  accountRef,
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
  observedAt,
  observedOnMachineId: null,
})

const account = (accountRef: string, over: object) => ({
  accountRef,
  providerKey: 'anthropic',
  label: 'claude4',
  kind: 'subscription',
  status: 'active',
  machines: [],
  nextAvailableAt: null,
  windows: [],
  stale: true,
  tightestWindow: null,
  suspendedModels: [],
  ...over,
})

const openCode = (digit: string, machines: string[]) =>
  account(digit.repeat(64), {
    providerKey: 'opencode',
    label: 'OpenCode',
    kind: 'install',
    machines,
  })

/** The shape the live fleet showed: seven entries for two accounts. */
const fleet = {
  object: 'fleet',
  machines: [],
  protectedRules: [],
  suspendedRoutes: [],
  accounts: [
    account(LEFTOVER, {}),
    account(SHORT, {
      planLabel: 'Claude Pro',
      machines: ['powerhouse'],
      stale: false,
      windows: [reading(SHORT, NOW - 30)],
    }),
    account(FULL, { planLabel: 'Claude Pro', machines: ['hz-main'] }),
    openCode('1', ['powerhouse']),
    openCode('2', ['foxy-boxy']),
    openCode('3', ['hz-main']),
    openCode('4', []),
  ],
} as unknown as FleetStatus

const count = (text: string, part: RegExp) =>
  text.split('\n').filter((line) => part.test(line)).length

describe('one account everywhere', () => {
  it('lists each account once in fleet status and its usage part', () => {
    const output = formatServerFleet(fleet, NOW)
    const [rows, usage] = output.split('Latest quota reading')
    expect(count(rows!, /^ {2}claude4 /)).toBe(1)
    expect(count(rows!, /^ {2}OpenCode /)).toBe(1)
    expect(count(usage!, /claude4/)).toBe(1)
    expect(count(usage!, /OpenCode/)).toBe(1)
    expect(usage).toContain('90% left in claude/five_hour')
  })

  it('lists each account once in the fleet context', () => {
    const context = buildFleetContext(fleet, NOW)
    expect(
      context.accounts.map((row) => [row.account, row.accountRef])
    ).toEqual([
      ['claude4', FULL],
      ['OpenCode', expect.any(String)],
    ])
    expect(context.accounts[0]).toMatchObject({ state: 'available' })
    expect(formatFleetContext(context)).not.toContain(
      'claude4 (anthropic): unknown'
    )
  })

  it('keeps one quota row per account', () => {
    expect(
      quotaCheckIn(
        fleetStatusSchema.shape.accounts.element.array().parse(fleet.accounts),
        NOW
      ).accounts.map((row) => row.accountRef)
    ).toHaveLength(2)
  })
})

describe('the daemon and a shortened reference', () => {
  const identity = {
    salt: 'salt',
    providerKey: 'anthropic',
    identity: 'account-uuid',
  }
  const derived = computeAccountRef(identity)
  const parts = {
    salt: identity.salt,
    machineId: 'machine',
    providerKey: identity.providerKey,
    kind: 'subscription' as const,
    hashIdentity: identity.identity,
    accountKey: 'claude4',
  }

  it('uses the full reference its sign-in derives', () => {
    expect(
      resolveAccountRefFromParts({
        ...parts,
        explicitAccountRef: derived.slice(0, 12),
      }).accountRef
    ).toBe(derived)
    expect(
      resolveAccountRefFromParts({
        ...parts,
        explicitAccountRef: '0'.repeat(12),
      }).accountRef
    ).toBe('0'.repeat(12))
  })

  it('applies a refusal recorded under either form', () => {
    const route = {
      scopeKey: 'claude',
      harnessKey: 'claude',
      accountRef: derived.slice(0, 12),
      reason: 'quota',
      status: 'suspended',
      resetAt: NOW + 60,
      observedAt: NOW - 60,
    } as unknown as Parameters<typeof activeQuotaRefusals>[0][number]
    expect(activeQuotaRefusals([route], derived, NOW)).toEqual([route])
  })
})

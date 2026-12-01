import { describe, expect, it } from 'vitest'
import type { IssueClaim } from '@876/projects/contracts'
import { claimLabel, claimsSummary } from './issue-claim-label'

const NOW = 1_800_000_000
const claim = (extra: Partial<IssueClaim> = {}): IssueClaim =>
  ({
    harness: 'claude',
    accountLabel: 'account-2',
    startedAt: NOW - 14 * 60,
    joined: false,
    ...extra,
  }) as IssueClaim

describe('claim labels', () => {
  it('names the harness, account and age', () => {
    expect(claimLabel(claim(), NOW)).toBe('claude (account-2) · 14m')
  })
  it('marks a joined claim and falls back to Agent', () => {
    expect(
      claimLabel(claim({ harness: null, accountLabel: null, joined: true }), NOW)
    ).toBe('Agent · 14m · joined')
  })
  it('summarises several claims and none', () => {
    expect(claimsSummary([claim(), claim()], NOW)).toBe(
      'claude (account-2) · 14m +1'
    )
    expect(claimsSummary([], NOW)).toBeNull()
    expect(claimsSummary(undefined, NOW)).toBeNull()
  })
})

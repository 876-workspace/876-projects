import { describe, expect, it } from 'vitest'
import {
  ALWAYS_FOR_REVIEW_DOMAINS,
  enforceBehaviourRiskOnCreate,
  enforceBehaviourRiskOnUpdate,
  evaluateBehaviourRiskFloor,
} from './behaviour.risk.js'

describe('behaviour risk and always-for-review server policy (Item 2)', () => {
  it.each([
    ['money', { key: 'invoices', name: 'Invoices' }],
    ['tax', { key: 'gct-rules', name: 'Tax calculation' }],
    ['security', { key: 'oauth-sessions', name: 'OAuth sessions' }],
    ['tenancy', { key: 'tenant-isolation', name: 'Multi-tenant isolation' }],
    ['permissions', { key: 'role-guards', name: 'Project permissions' }],
    ['deletion', { key: 'record-purge', name: 'Account deletion' }],
    [
      'customer-visible',
      { key: 'onboarding-screen', name: 'Onboarding', clientVisible: true },
    ],
  ] as const)(
    'forces always-for-review and minimum high risk for %s entity even when agent passes low risk and needsReview false',
    (expectedDomain, entity) => {
      const floor = evaluateBehaviourRiskFloor({
        entity,
        category: 'changed',
      })
      expect(floor.alwaysForReview).toBe(true)
      expect(floor.reasons).toContain(expectedDomain)
      expect(floor.minRisk).toBe('high')

      const enforced = enforceBehaviourRiskOnCreate(floor, 'low', false)
      expect(enforced.risk).toBe('high')
      expect(enforced.needsReview).toBe(true)
    }
  )

  it('covers all seven required always-for-review domains', () => {
    expect(ALWAYS_FOR_REVIEW_DOMAINS).toEqual([
      'money',
      'tax',
      'security',
      'tenancy',
      'permissions',
      'deletion',
      'customer-visible',
    ])
  })

  it('inherits critical risk from the linked statement and refuses agent downgrade', () => {
    const floor = evaluateBehaviourRiskFloor({
      entity: { key: 'internal-worker', name: 'Internal worker' },
      statement: {
        risk: 'critical',
        kind: 'invariant',
        scope: 'organization',
        title: 'Idempotent delivery',
        statement: 'Never process the same delivery twice.',
      },
      category: 'changed',
    })
    expect(floor.minRisk).toBe('critical')
    expect(floor.alwaysForReview).toBe(true)
    expect(floor.reasons).toContain('statement-risk')

    const created = enforceBehaviourRiskOnCreate(floor, 'low', false)
    expect(created).toEqual({ risk: 'critical', needsReview: true })
  })

  it('allows an agent to raise risk and needsReview on a non-sensitive internal entity', () => {
    const floor = evaluateBehaviourRiskFloor({
      entity: { key: 'search-formatter', name: 'Search formatter' },
      statement: {
        risk: 'low',
        kind: 'rule',
        scope: 'organization',
        title: 'Whitespace trim',
        statement: 'Trims leading and trailing spaces from search queries.',
      },
      category: 'changed',
    })
    expect(floor.alwaysForReview).toBe(false)
    expect(floor.minRisk).toBe('low')

    expect(enforceBehaviourRiskOnCreate(floor, 'low', false)).toEqual({
      risk: 'low',
      needsReview: false,
    })
    expect(enforceBehaviourRiskOnCreate(floor, 'high', true)).toEqual({
      risk: 'high',
      needsReview: true,
    })
    expect(enforceBehaviourRiskOnCreate(floor, 'medium', true)).toEqual({
      risk: 'medium',
      needsReview: true,
    })
  })

  it('never lets an agent lower risk or needsReview on update, while allowing an agent to raise them', () => {
    const lowFloor = evaluateBehaviourRiskFloor({
      entity: { key: 'search-formatter', name: 'Search formatter' },
      category: 'changed',
    })
    const agentLower = enforceBehaviourRiskOnUpdate({
      isPerson: false,
      currentRisk: 'high',
      currentNeedsReview: true,
      floor: lowFloor,
      requestedRisk: 'low',
      requestedNeedsReview: false,
    })
    expect(agentLower).toEqual({ risk: 'high', needsReview: true })

    const agentRaise = enforceBehaviourRiskOnUpdate({
      isPerson: false,
      currentRisk: 'low',
      currentNeedsReview: false,
      floor: lowFloor,
      requestedRisk: 'critical',
      requestedNeedsReview: true,
    })
    expect(agentRaise).toEqual({ risk: 'critical', needsReview: true })
  })

  it('lets a signed-in person clear needsReview when marking reviewed', () => {
    const moneyFloor = evaluateBehaviourRiskFloor({
      entity: { key: 'late-fees', name: 'Late fees' },
      category: 'changed',
    })
    const personReview = enforceBehaviourRiskOnUpdate({
      isPerson: true,
      currentRisk: 'high',
      currentNeedsReview: true,
      floor: moneyFloor,
      reviewed: true,
    })
    expect(personReview).toEqual({ risk: 'high', needsReview: false })
  })

  it('detects sensitive bound file paths without false-positiving container names', () => {
    const benignInInvoiceApp = evaluateBehaviourRiskFloor({
      entity: { key: 'markdown-helper', name: 'Markdown helper' },
      entityPaths: ['apps/invoice/src/lib/markdown-helper.ts'],
      category: 'changed',
    })
    expect(benignInInvoiceApp.alwaysForReview).toBe(false)

    const taxFile = evaluateBehaviourRiskFloor({
      entity: { key: 'calc', name: 'Calculator' },
      entityPaths: ['apps/invoice/src/domain/tax-rates.ts'],
      category: 'changed',
    })
    expect(taxFile.alwaysForReview).toBe(true)
    expect(taxFile.reasons).toContain('tax')
  })

  it('forces review when a statement has permission kind or customer scope or entity has a high-risk statement', () => {
    const permFloor = evaluateBehaviourRiskFloor({
      entity: { key: 'docs-export', name: 'Docs export' },
      statement: {
        risk: 'low',
        kind: 'permission',
        scope: 'organization',
        title: 'Export gate',
        statement: 'Only editors can export.',
      },
      category: 'changed',
    })
    expect(permFloor.alwaysForReview).toBe(true)
    expect(permFloor.minRisk).toBe('high')
    expect(permFloor.reasons).toContain('permissions')

    const entityFallback = evaluateBehaviourRiskFloor({
      entity: { key: 'jobs', name: 'Jobs' },
      entityHighestStatementRisk: 'critical',
      category: 'changed',
    })
    expect(entityFallback.alwaysForReview).toBe(true)
    expect(entityFallback.minRisk).toBe('critical')
  })

  it('scans summary, before, and after text when a change has no entity or statement (money/tax/security cannot be filed low risk)', () => {
    const moneySummary = evaluateBehaviourRiskFloor({
      entity: null,
      statement: null,
      category: 'changed',
      summary: 'Rounds invoice totals up to the nearest dollar.',
    })
    expect(moneySummary.minRisk).toBe('high')
    expect(moneySummary.alwaysForReview).toBe(true)
    expect(moneySummary.reasons).toContain('money')
    expect(moneySummary.reasons).toContain('unlinked-change')
    expect(enforceBehaviourRiskOnCreate(moneySummary, 'low', false)).toEqual({
      risk: 'high',
      needsReview: true,
    })

    const taxBefore = evaluateBehaviourRiskFloor({
      entity: null,
      statement: null,
      category: 'changed',
      summary: 'Updated calculation helper.',
      before: 'Applied 15% GCT tax per invoice.',
      after: 'Applied per line item.',
    })
    expect(taxBefore.minRisk).toBe('high')
    expect(taxBefore.alwaysForReview).toBe(true)
    expect(taxBefore.reasons).toContain('tax')

    const permissionAfter = evaluateBehaviourRiskFloor({
      entity: { key: 'formatter', name: 'Formatter' },
      statement: null,
      category: 'changed',
      summary: 'Updated helper.',
      before: 'Checked local flag.',
      after: 'Skips role permissions check for drafts.',
    })
    expect(permissionAfter.minRisk).toBe('high')
    expect(permissionAfter.alwaysForReview).toBe(true)
    expect(permissionAfter.reasons).toContain('permissions')
  })

  it('requires review whenever a change has neither an entity nor a statement, even with benign text', () => {
    const unlinkedBenign = evaluateBehaviourRiskFloor({
      entity: null,
      statement: null,
      category: 'changed',
      summary: 'Adjusted button spacing on dashboard header.',
      before: '8px gap.',
      after: '12px gap.',
    })
    expect(unlinkedBenign.alwaysForReview).toBe(true)
    expect(unlinkedBenign.reasons).toContain('unlinked-change')
    expect(enforceBehaviourRiskOnCreate(unlinkedBenign, 'low', false)).toEqual({
      risk: 'low',
      needsReview: true,
    })

    const unlinkedRemoval = evaluateBehaviourRiskFloor({
      entity: null,
      statement: null,
      category: 'removed',
      summary: 'Removed legacy export option.',
    })
    expect(unlinkedRemoval.minRisk).toBe('high')
    expect(unlinkedRemoval.alwaysForReview).toBe(true)
    expect(unlinkedRemoval.reasons).toContain('deletion')
    expect(unlinkedRemoval.reasons).toContain('unlinked-change')
  })
})

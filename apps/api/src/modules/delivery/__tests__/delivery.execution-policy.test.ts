import { describe, expect, it, vi } from 'vitest'
import type { ExecutionRule } from '@876/projects/contracts'
import { executionRulesSchema } from '@876/projects/contracts'
import {
  describeViolation,
  evaluateExecutionRules,
  familyMatches,
  pathMatchesGlob,
  reviewerSatisfies,
  reviewerSatisfiesWithCatalog,
  ruleMatches,
  type ExecutionSubject,
  type ExecutionWork,
} from '../delivery.execution-policy.js'

const billingRule: ExecutionRule = {
  match: { paths: ['apps/api/src/billing/**'] },
  require: {
    providers: { allow: ['anthropic', 'openai'] },
    dataTreatment: { noTrainingOnInputs: true },
    reviewer: { modelFamilies: ['claude-opus*'], independent: true },
  },
  reason: 'Billing code may only go to frontier providers that do not train.',
}

const work = (overrides: Partial<ExecutionWork> = {}): ExecutionWork => ({
  dataLevel: null,
  labels: [],
  issueType: null,
  ...overrides,
})

const subject = (
  overrides: Partial<ExecutionSubject> = {}
): ExecutionSubject => ({
  providers: ['anthropic'],
  harness: 'claude',
  treatment: { trainsOnInputs: false, zeroRetention: null },
  ...overrides,
})

describe('pathMatchesGlob', () => {
  it.each([
    ['apps/api/src/billing/**', 'apps/api/src/billing/invoice.ts', true],
    ['apps/api/src/billing/**', 'apps/api/src/billing/deep/er/x.ts', true],
    ['apps/api/src/billing/**', 'apps/api/src/other/x.ts', false],
    ['**/auth/*.ts', 'apps/api/src/auth/login.ts', true],
    ['**/auth/*.ts', 'apps/api/src/auth/sub/login.ts', false],
    ['apps/api/src/billing', 'apps/api/src/billing/x.ts', true],
    ['apps/api/src/billing', 'apps/api/src/billing-other/x.ts', false],
    ['./apps/api/**', 'apps/api/x.ts', true],
    ['src/?.ts', 'src/a.ts', true],
    ['src/?.ts', 'src/ab.ts', false],
  ])('%s against %s is %s', (glob, path, expected) => {
    expect(pathMatchesGlob(glob, path)).toBe(expected)
  })
})

describe('ruleMatches', () => {
  it('matches every piece of work when the rule matches nothing in particular', () => {
    expect(
      ruleMatches({ match: {}, require: {}, reason: 'always' }, work())
    ).toBe(true)
  })

  it('matches Brief scope globs that may cover the same files', () => {
    expect(
      ruleMatches(billingRule, work({ scopePaths: ['apps/api/src/**'] }))
    ).toBe(true)
    expect(
      ruleMatches(billingRule, work({ scopePaths: ['apps/web/**'] }))
    ).toBe(false)
  })

  it('matches changed paths against the rule glob, not by directory prefix', () => {
    const rule: ExecutionRule = {
      match: { paths: ['apps/api/**/billing*.ts'] },
      require: {},
      reason: 'r',
    }
    expect(
      ruleMatches(rule, work({ changedPaths: ['apps/api/src/billing.ts'] }))
    ).toBe(true)
    expect(
      ruleMatches(rule, work({ changedPaths: ['apps/api/src/other.ts'] }))
    ).toBe(false)
  })

  it('requires every match field to hold', () => {
    const rule: ExecutionRule = {
      match: {
        dataLevels: ['restricted'],
        labels: ['security'],
        issueTypes: ['bug'],
      },
      require: {},
      reason: 'r',
    }
    const matching = work({
      dataLevel: 'restricted',
      labels: ['Security'],
      issueType: 'bug',
    })
    expect(ruleMatches(rule, matching)).toBe(true)
    expect(ruleMatches(rule, { ...matching, dataLevel: 'internal' })).toBe(
      false
    )
    expect(ruleMatches(rule, { ...matching, dataLevel: null })).toBe(false)
    expect(ruleMatches(rule, { ...matching, labels: [] })).toBe(false)
    expect(ruleMatches(rule, { ...matching, issueType: 'task' })).toBe(false)
  })
})

describe('evaluateExecutionRules', () => {
  const restricted = work({ scopePaths: ['apps/api/src/billing/**'] })

  it('allows an eligible worker and lists the reviewer the rule requires', () => {
    const result = evaluateExecutionRules([billingRule], restricted, subject())
    expect(result.violations).toEqual([])
    expect(result.matched).toEqual([0])
    expect(result.reviewers).toEqual([
      { ruleIndex: 0, modelFamilies: ['claude-opus*'] },
    ])
  })

  it('ignores rules whose match does not apply', () => {
    const result = evaluateExecutionRules(
      [billingRule],
      work({ scopePaths: ['docs/**'] }),
      subject({ providers: ['deepseek'] })
    )
    expect(result).toEqual({ matched: [], violations: [], reviewers: [] })
  })

  it('refuses a provider outside the allow list, naming the rule and reason', () => {
    const result = evaluateExecutionRules(
      [billingRule],
      restricted,
      subject({ providers: ['deepseek'] })
    )
    expect(result.violations).toEqual([
      expect.objectContaining({
        ruleIndex: 0,
        requirement: 'provider-not-allowed',
        reason: billingRule.reason,
      }),
    ])
    expect(describeViolation(result.violations[0]!)).toContain(
      'Execution rule 1'
    )
  })

  it('refuses a route that passes through any provider that is not allowed', () => {
    const result = evaluateExecutionRules(
      [billingRule],
      restricted,
      subject({ providers: ['anthropic', 'openrouter'] })
    )
    expect(result.violations.map((v) => v.detail)).toEqual([
      expect.stringContaining('openrouter'),
    ])
  })

  it('refuses when the provider is not known and an allow list applies', () => {
    const result = evaluateExecutionRules(
      [billingRule],
      restricted,
      subject({ providers: [] })
    )
    expect(result.violations[0]?.requirement).toBe('provider-not-allowed')
  })

  it('refuses a denied provider even when no allow list is set', () => {
    const rule: ExecutionRule = {
      match: {},
      require: { providers: { deny: ['DeepSeek'] } },
      reason: 'no deepseek',
    }
    const result = evaluateExecutionRules(
      [rule],
      work(),
      subject({ providers: ['deepseek'] })
    )
    expect(result.violations[0]?.requirement).toBe('provider-denied')
  })

  it('refuses an account that trains on inputs and one whose treatment is unknown', () => {
    const trains = evaluateExecutionRules(
      [billingRule],
      restricted,
      subject({ treatment: { trainsOnInputs: true, zeroRetention: null } })
    )
    expect(trains.violations[0]?.requirement).toBe('training-on-inputs')
    const unknown = evaluateExecutionRules(
      [billingRule],
      restricted,
      subject({ treatment: { trainsOnInputs: null, zeroRetention: null } })
    )
    expect(unknown.violations[0]?.requirement).toBe('training-unknown')
  })

  it('requires zero retention to be confirmed, not merely unknown', () => {
    const rule: ExecutionRule = {
      match: {},
      require: { dataTreatment: { zeroRetention: true } },
      reason: 'retention',
    }
    const kinds = [true, false, null].map(
      (zeroRetention) =>
        evaluateExecutionRules(
          [rule],
          work(),
          subject({ treatment: { trainsOnInputs: false, zeroRetention } })
        ).violations[0]?.requirement
    )
    expect(kinds).toEqual([
      undefined,
      'zero-retention',
      'zero-retention-unknown',
    ])
  })

  it('waits for the account when treatment is deferred but still checks providers', () => {
    const ok = evaluateExecutionRules(
      [billingRule],
      restricted,
      subject({ treatment: 'deferred' })
    )
    expect(ok.violations).toEqual([])
    const bad = evaluateExecutionRules(
      [billingRule],
      restricted,
      subject({ treatment: 'deferred', providers: ['deepseek'] })
    )
    expect(bad.violations).toHaveLength(1)
  })

  it('limits harness families', () => {
    const rule: ExecutionRule = {
      match: {},
      require: { harnessFamilies: ['claude', 'codex'] },
      reason: 'h',
    }
    expect(
      evaluateExecutionRules([rule], work(), subject({ harness: 'opencode' }))
        .violations[0]?.requirement
    ).toBe('harness-family')
    expect(
      evaluateExecutionRules([rule], work(), subject({ harness: 'Codex' }))
        .violations
    ).toEqual([])
  })

  it('applies every matching rule so the strictest requirement wins', () => {
    const loose: ExecutionRule = {
      match: {},
      require: { providers: { allow: ['anthropic', 'openai', 'google'] } },
      reason: 'loose',
    }
    const strict: ExecutionRule = {
      match: { paths: ['apps/api/src/billing/**'] },
      require: { providers: { allow: ['anthropic'] } },
      reason: 'strict',
    }
    const result = evaluateExecutionRules(
      [loose, strict],
      restricted,
      subject({ providers: ['openai'] })
    )
    expect(result.matched).toEqual([0, 1])
    expect(result.violations.map((v) => v.ruleIndex)).toEqual([1])
  })
})

describe('reviewerSatisfies', () => {
  const required = [{ ruleIndex: 0, modelFamilies: ['claude-opus*'] }]
  const worker = { id: 'exec_worker' }

  it('accepts an independent reviewer of a listed model family', () => {
    expect(
      reviewerSatisfies(required, worker, {
        id: 'exec_review',
        parentExecutionId: 'exec_parent',
        modelFamily: 'claude-opus-5',
      })
    ).toBe(true)
  })

  it.each([
    [
      'the worker itself',
      {
        id: 'exec_worker',
        parentExecutionId: null,
        modelFamily: 'claude-opus-5',
      },
    ],
    [
      'an Execution the worker started',
      {
        id: 'exec_x',
        parentExecutionId: 'exec_worker',
        modelFamily: 'claude-opus-5',
      },
    ],
    [
      'another model family',
      { id: 'exec_x', parentExecutionId: null, modelFamily: 'gpt' },
    ],
    [
      'an unknown model family',
      { id: 'exec_x', parentExecutionId: null, modelFamily: null },
    ],
  ])('rejects %s', (_label, reviewer) => {
    expect(reviewerSatisfies(required, worker, reviewer)).toBe(false)
  })

  it('needs a family that every requirement lists', () => {
    expect(
      reviewerSatisfies(
        [...required, { ruleIndex: 1, modelFamilies: ['gpt'] }],
        worker,
        { id: 'r', parentExecutionId: null, modelFamily: 'claude-opus-5' }
      )
    ).toBe(false)
  })

  it('matches child families against ancestor requirements via familyMatches and catalog lookup', async () => {
    expect(familyMatches('claude', 'claude-opus', ['claude'])).toBe(true)
    expect(
      familyMatches('claude', 'claude-opus-5', ['claude-opus', 'claude'])
    ).toBe(true)
    // When a family row exists without `claude` as an ancestor, reject it.
    expect(familyMatches('claude', 'claude-opus', [])).toBe(false)
    // Fallback prefix behaviour when the family row is missing (ancestors = null).
    expect(familyMatches('claude', 'claude-opus', null)).toBe(true)
    expect(familyMatches('claude', 'claudette', null)).toBe(false)
    expect(familyMatches('claude-opus*', 'claude-opus-5', null)).toBe(true)

    const loadAncestors = vi.fn(async (family: string) =>
      family === 'claude-opus' ? ['claude'] : null
    )
    expect(
      await reviewerSatisfiesWithCatalog(
        [{ ruleIndex: 0, modelFamilies: ['claude'] }],
        worker,
        {
          id: 'exec_review',
          parentExecutionId: null,
          modelFamily: 'claude-opus',
        },
        loadAncestors
      )
    ).toBe(true)
    expect(loadAncestors).toHaveBeenCalledTimes(1)
    expect(loadAncestors).toHaveBeenCalledWith('claude-opus')

    // Missing family row falls back to prefix matching.
    expect(
      await reviewerSatisfiesWithCatalog(
        [{ ruleIndex: 0, modelFamilies: ['claude'] }],
        worker,
        {
          id: 'exec_review_2',
          parentExecutionId: null,
          modelFamily: 'claude-sonnet',
        },
        loadAncestors
      )
    ).toBe(true)
  })
})

describe('executionRulesSchema', () => {
  it('accepts the documented rule shape and defaults match', () => {
    const parsed = executionRulesSchema.parse([
      { require: { harnessFamilies: ['claude'] }, reason: 'r' },
      billingRule,
    ])
    expect(parsed[0]?.match).toEqual({})
  })

  it.each([
    ['an empty reason', [{ match: {}, require: {}, reason: ' ' }]],
    [
      'an empty allow list',
      [{ require: { providers: { allow: [] } }, reason: 'r' }],
    ],
    [
      'a non-independent reviewer',
      [
        {
          require: { reviewer: { modelFamilies: ['a'], independent: false } },
          reason: 'r',
        },
      ],
    ],
    [
      'an unknown data level',
      [{ match: { dataLevels: ['secret'] }, require: {}, reason: 'r' }],
    ],
    ['an unknown key', [{ match: {}, require: {}, reason: 'r', extra: 1 }]],
  ])('rejects %s', (_label, rules) => {
    expect(executionRulesSchema.safeParse(rules).success).toBe(false)
  })
})

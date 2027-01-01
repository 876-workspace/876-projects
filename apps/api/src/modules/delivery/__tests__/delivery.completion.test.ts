import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DOCS_MESSAGES } from '@876/projects/contracts'
import type { Prisma } from '../../../db/generated/prisma/client.js'
import {
  buildRunPolicySnapshot,
  docsAssessmentWarning,
  resolveHardCompletionBlockers,
  resolveResultCompletionBlockers,
  resolveFinalizationReadiness,
  resolveTrackingHealth,
  resolveTrackingRequirements,
  verificationOutcome,
  type RunCompletionState,
} from '../delivery.completion.js'

const repositoryMocks = vi.hoisted(() => {
  const tx = {
    run: {
      findFirst: vi.fn(),
    },
    $queryRaw: vi.fn(),
  }
  const prisma = {
    $transaction: vi.fn(async <T>(fn: (client: typeof tx) => Promise<T>) =>
      fn(tx)
    ),
  }
  return { tx, prisma }
})

vi.mock('../../../db/index.js', () => ({
  prisma: repositoryMocks.prisma,
}))

const { withRunTransaction } = await import('../delivery.repository.js')

function state(
  overrides: Partial<RunCompletionState> = {}
): RunCompletionState {
  return {
    checks: [],
    criteria: [],
    executions: [],
    reports: [],
    ...overrides,
    run: {
      id: 'run',
      strategy: 'direct',
      trackingPolicySnapshot: JSON.stringify(
        buildRunPolicySnapshot({
          trackingMode: 'standard',
          planPolicy: 'on-demand',
          reportPolicy: 'delegated-only',
          reconciliationPolicy: 'off',
          ...overrides.policy,
        })
      ),
      ...overrides.run,
    },
  }
}
const worker = {
  id: 'worker',
  status: 'completed',
  role: 'implementer',
  parentExecutionId: null,
}
const final = { executionId: 'worker', kind: 'implementation', status: 'final' }

describe('result-aware semantic completion', () => {
  it('blocks success while an assigned Brief is ready, dispatched, or running', () => {
    const briefs = [
      'draft',
      'ready',
      'dispatched',
      'running',
      'completed',
      'failed',
    ].map((status) => ({ id: status, status }))
    const snapshot = state({ briefs })
    expect(
      resolveResultCompletionBlockers(snapshot, 'completed')
    ).toContainEqual({
      kind: 'briefs',
      ids: ['ready', 'dispatched', 'running'],
    })
    expect(
      resolveResultCompletionBlockers(snapshot, 'failed').some(
        (blocker) => blocker.kind === 'briefs'
      )
    ).toBe(false)
  })
  it.each(['off', 'recommended', 'required'] as const)(
    'applies the %s verification policy matrix',
    (verificationPolicy) => {
      for (const status of [null, 'pending', 'failed', 'passed', 'waived']) {
        const snapshot = state({
          policy: {
            trackingMode: 'standard',
            planPolicy: 'off',
            reportPolicy: 'none',
            verificationPolicy,
          },
          checks: status ? [{ id: 'check', status }] : [],
        })
        const blockers = resolveResultCompletionBlockers(
          snapshot,
          'completed'
        ).filter((item) => item.kind === 'checks')
        expect(blockers.length > 0).toBe(
          verificationPolicy === 'required' &&
            !['passed', 'waived'].includes(status ?? '')
        )
        for (const result of [
          'partial',
          'blocked',
          'failed',
          'canceled',
          'interrupted',
        ] as const)
          expect(resolveResultCompletionBlockers(snapshot, result)).toEqual([])
        if (status === 'failed' && verificationPolicy !== 'required')
          expect(verificationOutcome(snapshot)).toBe('advisory-failed')
      }
    }
  )
  it('derives readiness independently from runtime observation', () => {
    const ready = state({
      run: { id: 'run', strategy: 'direct', status: 'verifying' },
      executions: [{ ...worker, status: 'running' }],
      taskAttempts: [{ id: 'task', status: 'completed' }],
      checks: [{ id: 'check', status: 'passed' }],
      criteria: [{ id: 'criterion', status: 'waived' }],
    })
    expect(resolveFinalizationReadiness(ready)).toBe('ready')
    expect(
      resolveFinalizationReadiness({
        ...ready,
        taskAttempts: [{ id: 'task', status: 'pending' }],
      })
    ).toBe('not-ready')
    expect(
      resolveFinalizationReadiness({
        ...ready,
        taskAttempts: [
          { id: 'task', status: 'pending', taskClass: 'correction' },
        ],
      })
    ).toBe('not-ready')
    expect(
      resolveFinalizationReadiness({
        ...ready,
        taskAttempts: [
          { id: 'task', status: 'completed', taskClass: 'correction' },
        ],
      })
    ).toBe('ready')
    expect(
      resolveFinalizationReadiness({
        ...ready,
        run: { ...ready.run, status: 'completed' },
      })
    ).toBe('terminal')
  })
  it('does not allow a required verification policy to pass without a check', () => {
    expect(
      resolveResultCompletionBlockers(
        state({
          policy: {
            trackingMode: 'standard',
            planPolicy: 'on-demand',
            reportPolicy: 'none',
            verificationPolicy: 'required',
          },
        }),
        'completed'
      )
    ).toContainEqual({ kind: 'checks', ids: ['run'] })
  })
  const unfinished = () =>
    state({
      run: { id: 'run', strategy: 'direct', status: 'verifying' },
      taskAttempts: [{ id: 'task', status: 'in-progress' }],
      checks: [{ id: 'check', status: 'pending' }],
      criteria: [{ id: 'criterion', status: 'pending' }],
    })
  it.each(['completed', 'canceled', 'skipped'])(
    'counts a %s to-do as settled for the Run and for its requirements',
    (status) => {
      const settled = state({ taskAttempts: [{ id: 'task', status }] })
      expect(
        resolveResultCompletionBlockers(settled, 'completed').map(
          (blocker) => blocker.kind
        )
      ).not.toContain('tasks')
      expect(resolveTrackingRequirements(settled)).toContainEqual(
        expect.objectContaining({ kind: 'tasks', state: 'satisfied' })
      )
    }
  )
  it.each(['pending', 'in-progress', 'blocked', 'failed'])(
    'counts a %s to-do as open for the Run and for its requirements',
    (status) => {
      const open = state({ taskAttempts: [{ id: 'task', status }] })
      expect(resolveResultCompletionBlockers(open, 'completed')).toContainEqual(
        { kind: 'tasks', ids: ['task'] }
      )
      expect(resolveTrackingRequirements(open)).toContainEqual(
        expect.objectContaining({ kind: 'tasks', state: 'pending' })
      )
    }
  )
  it('blocks success on unresolved semantic work', () => {
    expect(resolveResultCompletionBlockers(unfinished(), 'completed')).toEqual([
      { kind: 'tasks', ids: ['task'] },
      { kind: 'criteria', ids: ['criterion'] },
    ])
  })
  it.each(['partial', 'blocked', 'failed', 'canceled', 'interrupted'] as const)(
    'allows truthful %s termination with unresolved work',
    (result) => {
      const s = unfinished()
      s.run.status = 'implementing'
      expect(resolveResultCompletionBlockers(s, result)).toEqual([])
    }
  )
  it('allows success without Git artifacts or ordinary Step cleanup', () => {
    expect(
      resolveResultCompletionBlockers(
        state({
          run: { id: 'run', strategy: 'direct', status: 'verifying' },
          steps: [{ id: 'step', status: 'running' }],
        }),
        'completed'
      )
    ).toEqual([])
  })
  it('preserves explicit failed Steps as success blockers', () => {
    expect(
      resolveResultCompletionBlockers(
        state({
          run: { id: 'run', strategy: 'direct', status: 'verifying' },
          steps: [{ id: 'step', status: 'failed' }],
        }),
        'completed'
      )
    ).toEqual([{ kind: 'steps', ids: ['step'] }])
  })
})

const docsPolicy = {
  trackingMode: 'standard',
  planPolicy: 'on-demand',
  reportPolicy: 'delegated-only',
  docsImpactPolicy: 'required',
} as const
const noDebt = {
  blocked: 0,
  oldestBlockedAt: null,
}
function docsRequirement(
  required: {
    total: number
    missing: number
    incomplete: number
    incompleteUnitKeys?: string[]
  },
  extra: Partial<RunCompletionState> = {}
) {
  const s = state({
    policy: docsPolicy,
    docsEnabled: true,
    run: {
      id: 'run',
      strategy: 'direct',
      docsDebt: {
        ...noDebt,
        required: {
          incompleteUnitKeys: [],
          depth: 'standard',
          ...required,
        },
      },
    },
    ...extra,
  })
  return {
    s,
    requirement: resolveTrackingHealth(s).requirements.find(
      (r) => r.kind === 'documentation'
    ),
  }
}

describe('tracking v2 non-blocking completion', () => {
  it('reports a required page that does not exist as missing, with the next call', () => {
    const { s, requirement } = docsRequirement({
      total: 1,
      missing: 1,
      incomplete: 0,
    })
    expect(requirement?.state).toBe('missing')
    expect(requirement?.reason).toBe(
      'Docs: 1 pages required at depth standard. Next: the docs.check workflow with your changed paths.'
    )
    expect(requirement?.reason).toBe(
      DOCS_MESSAGES.requirementMissing
        .replace('{n}', '1')
        .replace('{depth}', 'standard')
    )
    expect(resolveHardCompletionBlockers(s)).toEqual([])
    expect(resolveTrackingHealth(s).status).toBe('attention-required')
  })
  it('reports pages that lack required fields as pending, naming the unit keys', () => {
    const { requirement } = docsRequirement({
      total: 1,
      missing: 0,
      incomplete: 1,
      incompleteUnitKeys: ['module:api/invoices'],
    })
    expect(requirement?.state).toBe('pending')
    expect(requirement?.reason).toBe(
      'Docs: 1 pages are missing required fields. Next: the docs.write workflow for module:api/invoices.'
    )
  })
  it('reports missing while any page is missing even when others are incomplete', () => {
    const { requirement } = docsRequirement({
      total: 2,
      missing: 1,
      incomplete: 1,
      incompleteUnitKeys: ['module:a'],
    })
    expect(requirement?.state).toBe('missing')
  })
  it('is satisfied when nothing is open', () => {
    const { requirement } = docsRequirement({
      total: 2,
      missing: 0,
      incomplete: 0,
    })
    expect(requirement?.state).toBe('satisfied')
    expect(requirement?.reason).toBe('Docs: nothing open.')
  })
  it('is not required when the Run has no docs requirement', () => {
    const { requirement } = docsRequirement({
      total: 0,
      missing: 0,
      incomplete: 0,
    })
    expect(requirement?.state).toBe('not-required')
    expect(requirement?.reason).toBe('Docs: nothing required.')
  })
  it('is not required and has no line when the Documentation module is off', () => {
    const { requirement } = docsRequirement(
      { total: 3, missing: 3, incomplete: 0 },
      { docsEnabled: false }
    )
    expect(requirement).toEqual({
      kind: 'documentation',
      state: 'not-required',
    })
  })
  it('warns, without blocking, when completing without a docs assessment', () => {
    const missing = docsRequirement({ total: 1, missing: 1, incomplete: 0 }).s
    expect(docsAssessmentWarning(missing)).toContain('the docs.check workflow')
    expect(resolveResultCompletionBlockers(missing, 'completed')).toEqual([])
    expect(
      docsAssessmentWarning(
        state({
          policy: docsPolicy,
          run: { id: 'run', strategy: 'direct', docsStatus: 'clean' },
        })
      )
    ).toBeNull()
    expect(
      docsAssessmentWarning(
        docsRequirement({ total: 0, missing: 0, incomplete: 0 }).s
      )
    ).toBeNull()
  })
  it('blocks on contracts when no policy is resolved: the default is required, never off (D08)', () => {
    const s = state({
      run: {
        id: 'run',
        strategy: 'direct',
        docsDebt: {
          blocked: 1,
          oldestBlockedAt: null,
          contract: 1,
          tier1Unresolved: ['http-route:endpoint:apps/api/invoices'],
          behaviourUnresolved: [],
        },
      },
    })
    expect(resolveHardCompletionBlockers(s)).toEqual([
      {
        kind: 'docs-gate-contracts',
        ids: ['http-route:endpoint:apps/api/invoices'],
      },
    ])
  })
  it('holds completion under required for a changed contract with no docs draft, and not once an exception clears it (D10)', () => {
    const debt = (ids: string[]) => ({
      blocked: ids.length,
      oldestBlockedAt: null,
      contract: ids.length,
      tier1Unresolved: ids,
      behaviourUnresolved: [],
      gate: 'contracts' as const,
    })
    const held = state({
      run: {
        id: 'run',
        strategy: 'direct',
        docsDebt: debt(['sdk-method:packages/sdk/issues.create']),
      },
    })
    expect(resolveHardCompletionBlockers(held)).toEqual([
      {
        kind: 'docs-gate-contracts',
        ids: ['sdk-method:packages/sdk/issues.create'],
      },
    ])
    // docsDebtForRun empties the list when an exception is recorded.
    const released = state({
      run: { id: 'run', strategy: 'direct', docsDebt: debt([]) },
    })
    expect(resolveHardCompletionBlockers(released)).toEqual([])
  })
  it('leaves completion unblocked when the resolved policy gate is off (advisory) or Docs is off', () => {
    const run = {
      id: 'run',
      strategy: 'direct',
      docsDebt: {
        blocked: 1,
        oldestBlockedAt: null,
        contract: 1,
        tier1Unresolved: ['http-route:endpoint:apps/api/invoices'],
        behaviourUnresolved: [],
        gate: 'off' as const,
      },
    }
    const advisory = state({ run })
    expect(resolveHardCompletionBlockers(advisory)).toEqual([])
    expect(resolveResultCompletionBlockers(advisory, 'completed')).toEqual([])
    const docsOff = state({
      docsEnabled: false,
      run: {
        ...run,
        docsDebt: { ...run.docsDebt, gate: 'contracts' as const },
      },
    })
    expect(resolveHardCompletionBlockers(docsOff)).toEqual([])
  })
  it('blocks completion with docs-gate-contracts when docs.gate is contracts and a contract requirement is open', () => {
    const s = state({
      docsGate: 'contracts',
      run: {
        id: 'run',
        strategy: 'direct',
        docsDebt: {
          blocked: 1,
          oldestBlockedAt: null,
          contract: 1,
          tier1Unresolved: ['http-route:endpoint:apps/api/invoices'],
          behaviourUnresolved: [],
        },
      },
    })
    expect(resolveHardCompletionBlockers(s)).toEqual([
      {
        kind: 'docs-gate-contracts',
        ids: ['http-route:endpoint:apps/api/invoices'],
      },
    ])
    expect(resolveResultCompletionBlockers(s, 'completed')).toContainEqual({
      kind: 'docs-gate-contracts',
      ids: ['http-route:endpoint:apps/api/invoices'],
    })
  })
  it('completes under docs.gate = contracts when only a behaviour requirement is open', () => {
    const s = state({
      docsGate: 'contracts',
      run: {
        id: 'run',
        strategy: 'direct',
        docsDebt: {
          blocked: 1,
          oldestBlockedAt: null,
          contract: 0,
          behaviour: 1,
          tier1Unresolved: [],
          behaviourUnresolved: ['business-rule:business-rule:./late-fees'],
        },
      },
    })
    expect(resolveHardCompletionBlockers(s)).toEqual([])
    expect(resolveResultCompletionBlockers(s, 'completed')).toEqual([])
  })
  it('blocks completion with docs-gate-all when docs.gate is all and a behaviour requirement has no no-impact reason, and completes once a no-impact reason is recorded', () => {
    const open = state({
      docsGate: 'all',
      run: {
        id: 'run',
        strategy: 'direct',
        docsDebt: {
          blocked: 1,
          oldestBlockedAt: null,
          contract: 0,
          behaviour: 1,
          tier1Unresolved: [],
          behaviourUnresolved: ['business-rule:business-rule:./late-fees'],
        },
      },
    })
    expect(resolveHardCompletionBlockers(open)).toEqual([
      {
        kind: 'docs-gate-all',
        ids: ['business-rule:business-rule:./late-fees'],
      },
    ])
    expect(resolveResultCompletionBlockers(open, 'completed')).toContainEqual({
      kind: 'docs-gate-all',
      ids: ['business-rule:business-rule:./late-fees'],
    })

    // With a recorded no-impact reason, the requirement is no longer in behaviourUnresolved
    const withNoImpact = state({
      docsGate: 'all',
      run: {
        id: 'run',
        strategy: 'direct',
        docsDebt: {
          blocked: 0,
          oldestBlockedAt: null,
          contract: 0,
          behaviour: 0,
          tier1Unresolved: [],
          behaviourUnresolved: [],
        },
      },
    })
    expect(resolveHardCompletionBlockers(withNoImpact)).toEqual([])
    expect(resolveResultCompletionBlockers(withNoImpact, 'completed')).toEqual(
      []
    )
  })
  it.each(['failed', 'canceled', 'interrupted'] as const)(
    'lets a %s Run terminate under docs.gate = all with open contract and behaviour requirements',
    (result) => {
      const open = state({
        docsGate: 'all',
        run: {
          id: 'run',
          strategy: 'direct',
          docsDebt: {
            blocked: 2,
            oldestBlockedAt: null,
            contract: 1,
            behaviour: 1,
            tier1Unresolved: ['http-route:endpoint:apps/api/invoices'],
            behaviourUnresolved: ['business-rule:business-rule:./late-fees'],
          },
        },
      })
      expect(resolveResultCompletionBlockers(open, result)).toEqual([])
    }
  )
  it('lets a gate pinned on the Run tighten the policy gate but never weaken it', () => {
    const debt = {
      blocked: 1,
      oldestBlockedAt: null,
      contract: 1,
      tier1Unresolved: ['http-route:endpoint:apps/api/invoices'],
    }
    const pinnedOff = state({
      run: {
        id: 'run',
        strategy: 'direct',
        preferences: [{ key: 'docs.gate', value: 'off' }],
        docsDebt: { ...debt, gate: 'contracts' as const },
      },
    })
    expect(resolveHardCompletionBlockers(pinnedOff)).toEqual([
      {
        kind: 'docs-gate-contracts',
        ids: ['http-route:endpoint:apps/api/invoices'],
      },
    ])

    const pinnedContracts = state({
      run: {
        id: 'run',
        strategy: 'direct',
        preferences: [{ key: 'docs.gate', value: 'contracts' }],
        docsDebt: { ...debt, gate: 'off' as const },
      },
    })
    expect(resolveHardCompletionBlockers(pinnedContracts)).toEqual([
      {
        kind: 'docs-gate-contracts',
        ids: ['http-route:endpoint:apps/api/invoices'],
      },
    ])
  })
  it('snapshots advisory enforcement by default and preserves explicit opt-ins', () => {
    const base = {
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      docsImpactPolicy: 'required',
    }
    const snapshot = buildRunPolicySnapshot(base)
    expect(snapshot.docsEnforcementPolicy).toBe('advisory')
    const optedIn = buildRunPolicySnapshot({
      ...base,
      docsEnforcementPolicy: 'required-for-health',
    })
    expect(optedIn.docsEnforcementPolicy).toBe('required-for-health')
  })
  it('never blocks on missing plan, verification, reports, steps, tasks, criteria', () => {
    const policy = {
      trackingMode: 'standard',
      planPolicy: 'required',
      reportPolicy: 'all-executions',
      verificationPolicy: 'required',
    }
    const s = state({
      policy,
      steps: [{ id: 'running', status: 'running' }],
      taskAttempts: [{ id: 'active', status: 'in-progress' }],
      checks: [],
      criteria: [{ id: 'c', status: 'pending' }],
      executions: [worker],
    })
    expect(resolveHardCompletionBlockers(s)).toEqual([])
    const health = resolveTrackingHealth(s)
    expect(health.status).toBe('attention-required')
    const kinds = new Map(health.requirements.map((r) => [r.kind, r.state]))
    expect(kinds.get('plan')).toBe('missing')
    expect(kinds.get('verification')).toBe('missing')
    expect(kinds.get('report')).toBe('missing')
    expect(kinds.get('steps')).toBe('pending')
    expect(kinds.get('tasks')).toBe('pending')
    expect(kinds.get('criteria')).toBe('pending')
  })
  it('marks failed verification as tracking failed without blocking', () => {
    const s = state({
      checks: [{ id: 'f', status: 'failed' }],
      executions: [worker],
      reports: [final],
    })
    expect(resolveHardCompletionBlockers(s)).toEqual([])
    const health = resolveTrackingHealth(s)
    expect(health.status).toBe('attention-required')
    expect(
      health.requirements.find((r) => r.kind === 'verification')?.state
    ).toBe('failed')
    expect(health.summary.failed).toBeGreaterThan(0)
  })
  it('blocks only active executions', () => {
    const running = { ...worker, id: 'active', status: 'running' }
    expect(
      resolveHardCompletionBlockers(state({ executions: [running] }))
    ).toEqual([{ kind: 'executions', ids: ['active'] }])
    expect(
      resolveHardCompletionBlockers(
        state({ executions: [{ ...worker, status: 'queued' }] })
      )
    ).toHaveLength(1)
    expect(
      resolveHardCompletionBlockers(
        state({ executions: [worker], reports: [final] })
      )
    ).toEqual([])
  })
  it('allows only the active root Execution named by the Run finalizer', () => {
    const activeRoot = {
      ...worker,
      id: 'root',
      status: 'running',
      parentExecutionId: null,
    }
    expect(
      resolveHardCompletionBlockers(state({ executions: [activeRoot] }), 'root')
    ).toEqual([])
    expect(
      resolveHardCompletionBlockers(
        state({
          executions: [
            activeRoot,
            {
              ...worker,
              id: 'child',
              status: 'running',
              parentExecutionId: 'root',
            },
          ],
        }),
        'root'
      )
    ).toEqual([{ kind: 'executions', ids: ['child'] }])
    expect(
      resolveHardCompletionBlockers(
        state({ executions: [{ ...activeRoot, id: 'other' }] }),
        'root'
      )
    ).toEqual([{ kind: 'executions', ids: ['other', 'root'] }])
    expect(
      resolveHardCompletionBlockers(
        state({ executions: [{ ...activeRoot, status: 'queued' }] }),
        'root'
      )
    ).toEqual([{ kind: 'executions', ids: ['root'] }])
  })
  it('strict mode surfaces more requirements but never blocks truthful termination', () => {
    const policy = {
      trackingMode: 'strict',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
    }
    const s = state({ policy, executions: [worker] })
    expect(resolveHardCompletionBlockers(s)).toEqual([])
    const health = resolveTrackingHealth(s)
    expect(health.requirements.find((r) => r.kind === 'plan')?.state).toBe(
      'missing'
    )
    expect(health.status).toBe('attention-required')
  })
  it('light mode treats missing reports as not-required', () => {
    const policy = {
      trackingMode: 'light',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
    }
    const s = state({ policy, executions: [worker] })
    expect(
      resolveTrackingRequirements(s).find((r) => r.kind === 'report')?.state
    ).toBe('satisfied')
  })
  it('tracking health is recalculable to complete after gaps resolved', () => {
    const policy = {
      trackingMode: 'standard',
      planPolicy: 'required',
      reportPolicy: 'all-executions',
      verificationPolicy: 'required',
      docsImpactPolicy: 'required',
    }
    const incomplete = state({ policy, executions: [worker] })
    expect(resolveTrackingHealth(incomplete).status).toBe('attention-required')
    const complete = state({
      policy,
      run: {
        id: 'run',
        strategy: 'direct',
        planId: 'p',
        planRevisionId: 'r',
        docsStatus: 'clean',
        documentationEvidence: [{ docsRevisionId: 'drv_1', pageId: 'dpg_1' }],
      },
      checks: [{ id: 'v', status: 'passed' }],
      criteria: [{ id: 'c', status: 'passed' }],
      executions: [worker],
      reports: [final],
    })
    const health = resolveTrackingHealth(complete)
    expect(health.status).toBe('complete')
    expect(health.summary.failed).toBe(0)
    expect(health.summary.pending).toBe(0)
  })
})

describe('tracking v2 requirement evaluation', () => {
  // Quiet baseline: every optional policy off so each test isolates one
  // requirement. A completed direct execution keeps execution-record
  // satisfied unless the test removes it.
  const quiet = {
    trackingMode: 'standard',
    planPolicy: 'off',
    reportPolicy: 'none',
    verificationPolicy: 'off',
    docsImpactPolicy: 'off',
    reconciliationPolicy: 'off',
    developmentLinkPolicy: 'off',
  }
  const kinds = (s: RunCompletionState) =>
    new Map(resolveTrackingRequirements(s).map((r) => [r.kind, r.state]))

  it('counts satisfied and not-required separately in the summary', () => {
    const health = resolveTrackingHealth(
      state({ policy: quiet, executions: [worker] })
    )
    const { satisfied, notRequired, pending, missing, failed, unavailable } =
      health.summary
    expect(health.status).toBe('complete')
    expect(pending).toBe(0)
    expect(missing).toBe(0)
    expect(failed).toBe(0)
    expect(unavailable).toBe(0)
    expect(satisfied + notRequired).toBe(health.requirements.length)
    expect(satisfied).toBeGreaterThan(0)
    expect(notRequired).toBeGreaterThan(0)
  })

  it('treats every execution terminal state as terminable', () => {
    for (const status of [
      'completed',
      'failed',
      'canceled',
      'killed',
      'quota-exhausted',
    ]) {
      const s = state({
        policy: quiet,
        executions: [{ ...worker, id: status, status }],
      })
      expect(resolveHardCompletionBlockers(s)).toEqual([])
    }
  })

  it('maps report states to tracking states without blocking', () => {
    const policy = { ...quiet, reportPolicy: 'all-executions' }
    expect(
      kinds(state({ policy, executions: [worker], reports: [final] })).get(
        'report'
      )
    ).toBe('satisfied')
    for (const status of ['partial', 'superseded']) {
      expect(
        kinds(
          state({
            policy,
            executions: [worker],
            reports: [
              { executionId: 'worker', kind: 'implementation', status },
            ],
          })
        ).get('report')
      ).toBe('missing')
    }
    expect(
      kinds(state({ policy, executions: [worker], reports: [] })).get('report')
    ).toBe('missing')
  })

  it('maps verification states to tracking states without blocking', () => {
    const required = { ...quiet, verificationPolicy: 'required' }
    expect(
      kinds(
        state({ policy: required, checks: [{ id: 'v', status: 'passed' }] })
      ).get('verification')
    ).toBe('satisfied')
    expect(
      kinds(
        state({ policy: required, checks: [{ id: 'v', status: 'pending' }] })
      ).get('verification')
    ).toBe('pending')
    expect(
      kinds(
        state({ policy: required, checks: [{ id: 'v', status: 'failed' }] })
      ).get('verification')
    ).toBe('failed')
    // Skipped is not evidence of passing verification.
    expect(
      kinds(
        state({ policy: required, checks: [{ id: 'v', status: 'skipped' }] })
      ).get('verification')
    ).toBe('missing')
    expect(
      kinds(state({ policy: required, checks: [] })).get('verification')
    ).toBe('missing')
    const recommended = { ...quiet, verificationPolicy: 'recommended' }
    expect(
      kinds(state({ policy: recommended, checks: [] })).get('verification')
    ).toBe('pending')
  })

  it('maps criteria, steps, and task attempts to tracking states', () => {
    const s = state({
      policy: quiet,
      executions: [worker],
      criteria: [
        { id: 'passed', status: 'passed' },
        { id: 'waived', status: 'waived' },
      ],
      steps: [
        { id: 'done', status: 'completed' },
        { id: 'cancelled', status: 'canceled' },
        { id: 'skipped', status: 'skipped' },
      ],
      taskAttempts: [
        { id: 't1', status: 'completed' },
        { id: 't2', status: 'canceled' },
        { id: 't3', status: 'skipped' },
      ],
    })
    expect(kinds(s).get('criteria')).toBe('satisfied')
    expect(kinds(s).get('steps')).toBe('satisfied')
    expect(kinds(s).get('tasks')).toBe('satisfied')
    const open = state({
      policy: quiet,
      executions: [worker],
      criteria: [{ id: 'c', status: 'pending' }],
      steps: [
        { id: 'r', status: 'running' },
        { id: 'b', status: 'blocked' },
        { id: 'p', status: 'pending' },
        { id: 'f', status: 'failed' },
      ],
      taskAttempts: [
        { id: 'p', status: 'pending' },
        { id: 'i', status: 'in-progress' },
        { id: 'b', status: 'blocked' },
        { id: 'f', status: 'failed' },
      ],
    })
    expect(resolveHardCompletionBlockers(open)).toEqual([])
    expect(kinds(open).get('criteria')).toBe('pending')
    expect(kinds(open).get('steps')).toBe('pending')
    expect(kinds(open).get('tasks')).toBe('pending')
  })

  it('requires reconciliation for health without blocking termination', () => {
    const required = { ...quiet, reconciliationPolicy: 'required' }
    const missing = state({ policy: required, executions: [worker] })
    expect(resolveHardCompletionBlockers(missing)).toEqual([])
    expect(kinds(missing).get('reconciliation')).toBe('missing')
    expect(resolveTrackingHealth(missing).status).toBe('attention-required')
    const done = state({
      policy: required,
      executions: [worker],
      reconciliation: { performed: true },
    })
    expect(kinds(done).get('reconciliation')).toBe('satisfied')
    const off = state({ policy: quiet, executions: [worker] })
    expect(kinds(off).get('reconciliation')).toBe('not-required')
  })

  it('derives software reconciliation from touched entities only', () => {
    const policy = { ...quiet, reconciliationPolicy: 'required' }
    const touched = [{ entityId: 'swent_1' }]
    // No touched entity is applicable; the missing reconciliation itself is
    // reported separately, never as a project-catalog scan.
    expect(
      kinds(state({ policy, executions: [worker] })).get(
        'software-reconciliation'
      )
    ).toBe('not-required')
    // Touched entities with open docs stay visible as a gap.
    expect(
      kinds(
        state({
          policy,
          executions: [worker],
          touchedEntities: [{ ...touched[0], docsStatus: 'open' }],
          reconciliation: { performed: true },
        })
      ).get('software-reconciliation')
    ).toBe('pending')
    // Touched entities reconciled with docs resolved: healthy.
    expect(
      kinds(
        state({
          policy,
          executions: [worker],
          run: {
            id: 'run',
            strategy: 'direct',
            docsStatus: 'clean',
            documentationEvidence: [
              { docsRevisionId: 'drv_1', pageId: 'dpg_1' },
            ],
          },
          touchedEntities: [{ ...touched[0], docsStatus: 'resolved' }],
          reconciliation: { performed: true },
        })
      ).get('software-reconciliation')
    ).toBe('satisfied')
  })

  it('surfaces stale touched bindings as attention without blocking', () => {
    const policy = { ...quiet, reconciliationPolicy: 'required' }
    const touched = [{ entityId: 'swent_1' }]
    expect(
      kinds(
        state({
          policy,
          executions: [worker],
          touchedEntities: touched,
          reconciliation: { performed: true },
          staleBindings: { possiblyStale: 0, needsReview: 2 },
        })
      ).get('stale-reference')
    ).toBe('pending')
    expect(
      kinds(
        state({
          policy,
          executions: [worker],
          touchedEntities: touched,
          reconciliation: { performed: true },
          staleBindings: { possiblyStale: 1, needsReview: 0 },
        })
      ).get('stale-reference')
    ).toBe('pending')
    const clean = state({
      policy,
      executions: [worker],
      touchedEntities: touched,
      reconciliation: { performed: true },
      staleBindings: { possiblyStale: 0, needsReview: 0 },
    })
    expect(kinds(clean).get('stale-reference')).toBe('satisfied')
    // Untouched scope never reports stale references.
    expect(
      kinds(
        state({
          policy,
          executions: [worker],
          reconciliation: { performed: true },
        })
      ).get('stale-reference')
    ).toBe('not-required')
  })

  it('expects only known development artifacts, never a PR', () => {
    const policy = { ...quiet, developmentLinkPolicy: 'when-known' }
    // No known branch or commit: nothing expected.
    expect(
      kinds(state({ policy, executions: [worker] })).get('development-link')
    ).toBe('satisfied')
    // Known branch without a link: gap, not a blocker.
    const branch = state({
      policy,
      executions: [worker],
      run: { id: 'run', strategy: 'direct', workingBranch: 'feature/x' },
    })
    expect(resolveHardCompletionBlockers(branch)).toEqual([])
    expect(kinds(branch).get('development-link')).toBe('missing')
    // Known commit without a link: gap.
    const commit = state({
      policy,
      executions: [worker],
      run: { id: 'run', strategy: 'direct', headRevision: 'abc' },
    })
    expect(kinds(commit).get('development-link')).toBe('missing')
    // Links preserve known artifacts.
    const linked = state({
      policy,
      executions: [worker],
      run: { id: 'run', strategy: 'direct', workingBranch: 'feature/x' },
      developmentLinks: [{ kind: 'branch', runId: 'run' }],
    })
    expect(kinds(linked).get('development-link')).toBe('satisfied')
    const anotherRunsBranch = state({
      policy,
      executions: [worker],
      run: { id: 'run', strategy: 'direct', workingBranch: 'feature/x' },
      developmentLinks: [{ kind: 'branch', runId: 'another-run' }],
    })
    expect(kinds(anotherRunsBranch).get('development-link')).toBe('missing')
  })

  it('flags a terminal run with no execution history as a gap', () => {
    const terminal = state({
      policy: quiet,
      run: { id: 'run', strategy: 'direct', status: 'completed' },
      executions: [],
    })
    expect(kinds(terminal).get('execution-record')).toBe('missing')
    const s = state({ policy: quiet, executions: [] })
    expect(resolveHardCompletionBlockers(s)).toEqual([])
    expect(kinds(s).get('execution-record')).toBe('pending')
    expect(resolveTrackingHealth(s).status).toBe('attention-required')
    const light = state({
      policy: { ...quiet, trackingMode: 'light' },
      executions: [],
    })
    expect(kinds(light).get('execution-record')).toBe('not-required')
  })

  it('resolves tracking expectations from the run snapshot, not current policy', () => {
    const lightSnapshot = {
      trackingMode: 'light',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      verificationPolicy: 'recommended',
      docsImpactPolicy: 'ask-on-change',
      reconciliationPolicy: 'recommended',
      developmentLinkPolicy: 'when-known',
    }
    const strictProject = {
      trackingMode: 'strict',
      planPolicy: 'required',
      reportPolicy: 'all-executions',
      verificationPolicy: 'required',
      docsImpactPolicy: 'required',
      reconciliationPolicy: 'required',
      developmentLinkPolicy: 'when-known',
    }
    // Run started under light: still evaluated as light after the project
    // moves to strict.
    const old = state({
      policy: strictProject,
      executions: [worker],
      run: {
        id: 'run',
        strategy: 'direct',
        trackingPolicySnapshot: JSON.stringify(lightSnapshot),
      },
    })
    expect(kinds(old).get('plan')).toBe('not-required')
    // New run after the change snapshots strict expectations.
    const fresh = state({
      policy: strictProject,
      run: {
        id: 'run',
        strategy: 'direct',
        trackingPolicySnapshot: JSON.stringify(
          buildRunPolicySnapshot(strictProject)
        ),
      },
      executions: [worker],
    })
    expect(kinds(fresh).get('plan')).toBe('missing')
    // A Run snapshot with missing fields falls back to DEVELOPMENT_POLICY_DEFAULTS.
    const partial = state({
      policy: strictProject,
      executions: [worker],
      run: {
        id: 'run',
        strategy: 'direct',
        trackingPolicySnapshot: JSON.stringify({ trackingMode: 'light' }),
      },
    })
    expect(kinds(partial).get('plan')).toBe('not-required')
  })

  it('snapshots unversioned policy choices in run snapshots', () => {
    const project = {
      trackingMode: 'strict',
      planPolicy: 'required',
      reportPolicy: 'all-executions',
      verificationPolicy: 'required',
      docsImpactPolicy: 'required',
      reconciliationPolicy: 'recommended',
      developmentLinkPolicy: 'when-known',
    }
    const s = state({ policy: project, executions: [worker] })
    expect(kinds(s).get('plan')).toBe('missing')
    expect(kinds(s).get('reconciliation')).toBe('pending')
    expect(resolveHardCompletionBlockers(s)).toEqual([])
    const snapshot = buildRunPolicySnapshot(project)
    expect(snapshot).toEqual({
      trackingMode: 'strict',
      planPolicy: 'required',
      reportPolicy: 'all-executions',
      verificationPolicy: 'required',
      docsImpactPolicy: 'required',
      docsEnforcementPolicy: 'advisory',
      reconciliationPolicy: 'recommended',
      developmentLinkPolicy: 'when-known',
    })
    expect('version' in snapshot).toBe(false)
    const pinned = state({
      policy: { ...project, trackingMode: 'light' },
      run: {
        id: 'run',
        strategy: 'direct',
        trackingPolicySnapshot: JSON.stringify(snapshot),
      },
      executions: [worker],
    })
    expect(kinds(pinned).get('plan')).toBe('missing')
    expect(kinds(pinned).get('reconciliation')).toBe('pending')
  })
})

describe('external GitHub evidence', () => {
  const required = {
    trackingMode: 'standard' as const,
    planPolicy: 'off' as const,
    reportPolicy: 'none' as const,
    verificationPolicy: 'required' as const,
  }
  it.each(['passed', 'failed'])(
    'is not verification for the gate when %s',
    (status) => {
      const snapshot = state({
        policy: required,
        checks: [{ id: 'gh', status, evidenceProvenance: 'external' }],
      })
      expect(verificationOutcome(snapshot)).toBe('required-missing')
      expect(
        resolveResultCompletionBlockers(snapshot, 'completed').map(
          (b) => b.kind
        )
      ).toContain('checks')
    }
  )
  it('does not hide 876 proof recorded beside it', () => {
    const snapshot = state({
      policy: required,
      checks: [
        { id: 'gh', status: 'failed', evidenceProvenance: 'external' },
        { id: 'v', status: 'passed', evidenceProvenance: 'manual' },
      ],
    })
    expect(verificationOutcome(snapshot)).toBe('passed')
  })
})

describe('withRunTransaction', () => {
  beforeEach(() => {
    repositoryMocks.tx.run.findFirst.mockReset()
    repositoryMocks.tx.$queryRaw.mockReset()
    repositoryMocks.prisma.$transaction.mockClear()
  })

  it('passes explicit maxWait and timeout options when opening its own transaction', async () => {
    const lockedRun = {
      id: 'imprun_large',
      tenantId: 'prjten_1',
      issueId: 'iss_1',
      status: 'verifying',
    }
    repositoryMocks.tx.run.findFirst
      .mockResolvedValueOnce({ issueId: 'iss_1' })
      .mockResolvedValueOnce(lockedRun)
    repositoryMocks.tx.$queryRaw
      .mockResolvedValueOnce([{ id: 'iss_1' }])
      .mockResolvedValueOnce([{ id: 'imprun_large' }])
      .mockResolvedValueOnce([])

    const operation = vi.fn(async (_tx, run) => ({ ok: true, runId: run.id }))

    const result = await withRunTransaction(
      'prjten_1',
      'imprun_large',
      operation
    )

    expect(result).toEqual({ ok: true, runId: 'imprun_large' })
    expect(repositoryMocks.prisma.$transaction).toHaveBeenCalledTimes(1)
    expect(repositoryMocks.prisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { maxWait: 2_000, timeout: 20_000 }
    )
    expect(operation).toHaveBeenCalledWith(repositoryMocks.tx, lockedRun)
  })

  it('reuses a caller-supplied nested transaction without calling prisma.$transaction', async () => {
    const lockedRun = {
      id: 'imprun_nested',
      tenantId: 'prjten_1',
      issueId: 'iss_nested',
      status: 'verifying',
    }
    const nestedTx = {
      run: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({ issueId: 'iss_nested' })
          .mockResolvedValueOnce(lockedRun),
      },
      $queryRaw: vi
        .fn()
        .mockResolvedValueOnce([{ id: 'iss_nested' }])
        .mockResolvedValueOnce([{ id: 'imprun_nested' }])
        .mockResolvedValueOnce([]),
    }

    const operation = vi.fn(async (_tx, run) => run.id)

    const result = await withRunTransaction(
      'prjten_1',
      'imprun_nested',
      operation,
      nestedTx as unknown as Prisma.TransactionClient
    )

    expect(result).toBe('imprun_nested')
    expect(repositoryMocks.prisma.$transaction).not.toHaveBeenCalled()
    expect(operation).toHaveBeenCalledWith(nestedTx, lockedRun)
  })
})

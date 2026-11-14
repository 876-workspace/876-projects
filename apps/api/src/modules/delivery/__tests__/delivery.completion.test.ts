import { describe, expect, it } from 'vitest'
import { DOCS_MESSAGES } from '@876/projects/contracts'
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

describe('tracking v2 non-blocking completion', () => {
  it('never blocks on missing documentation; reports attention-required', () => {
    const policy = {
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      docsImpactPolicy: 'required',
    }
    const s = state({ policy })
    expect(resolveHardCompletionBlockers(s)).toEqual([])
    const health = resolveTrackingHealth(s)
    expect(health.status).toBe('attention-required')
    expect(
      health.requirements.find((r) => r.kind === 'documentation')?.state
    ).toBe('missing')
  })
  it('permits needs-attention docs as valid terminal tracking state', () => {
    const policy = {
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      docsImpactPolicy: 'required',
    }
    const s = state({
      policy,
      run: { id: 'run', strategy: 'direct', docsStatus: 'needs-attention' },
    })
    expect(resolveHardCompletionBlockers(s)).toEqual([])
    expect(resolveTrackingHealth(s).status).toBe('attention-required')
    expect(
      resolveTrackingHealth(s).requirements.find(
        (r) => r.kind === 'documentation'
      )?.state
    ).toBe('pending')
  })
  it('reports failing docs as missing under explicit required-for-health enforcement', () => {
    const policy = {
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      docsImpactPolicy: 'required',
      docsEnforcementPolicy: 'required-for-health',
    }
    const s = state({
      policy,
      run: { id: 'run', strategy: 'direct', docsStatus: 'failing' },
    })
    expect(
      resolveTrackingHealth(s).requirements.find(
        (r) => r.kind === 'documentation'
      )?.state
    ).toBe('missing')
  })
  it('warns, without blocking, when completing without a docs assessment', () => {
    const policy = {
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      docsImpactPolicy: 'required',
    }
    const missing = state({
      policy,
      run: { id: 'run', strategy: 'direct' },
    })
    expect(docsAssessmentWarning(missing)).toContain('docs_check')
    expect(resolveResultCompletionBlockers(missing, 'completed')).toEqual([])
    expect(
      docsAssessmentWarning(
        state({
          policy,
          run: { id: 'run', strategy: 'direct', docsStatus: 'clean' },
        })
      )
    ).toBeNull()
    expect(
      docsAssessmentWarning(
        state({
          policy: { ...policy, docsImpactPolicy: 'off' },
          run: { id: 'run', strategy: 'direct' },
        })
      )
    ).toBeNull()
  })
  it('keeps failing docs pending under the advisory default', () => {
    const policy = {
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      docsImpactPolicy: 'required',
    }
    const s = state({
      policy,
      run: { id: 'run', strategy: 'direct', docsStatus: 'failing' },
    })
    expect(
      resolveTrackingHealth(s).requirements.find(
        (r) => r.kind === 'documentation'
      )?.state
    ).toBe('pending')
  })
  it('keeps failing docs pending under advisory enforcement', () => {
    const policy = {
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      docsImpactPolicy: 'required',
      docsEnforcementPolicy: 'advisory',
    }
    const s = state({
      policy,
      run: { id: 'run', strategy: 'direct', docsStatus: 'failing' },
    })
    expect(
      resolveTrackingHealth(s).requirements.find(
        (r) => r.kind === 'documentation'
      )?.state
    ).toBe('pending')
  })
  it('surfaces docs debt count and age on needs-attention', () => {
    const policy = {
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      docsImpactPolicy: 'required',
    }
    const threeDaysAgo = Math.floor(Date.now() / 1000) - 3 * 86400
    const s = state({
      policy,
      run: {
        id: 'run',
        strategy: 'direct',
        docsStatus: 'needs-attention',
        docsDebt: { blocked: 2, oldestBlockedAt: threeDaysAgo },
      },
    })
    const requirement = resolveTrackingHealth(s).requirements.find(
      (r) => r.kind === 'documentation'
    )
    expect(requirement?.state).toBe('pending')
    expect(requirement?.reason).toBe(
      'Docs debt is open on this Run (2 blocked obligations, oldest 3 days old)'
    )
  })
  it('surfaces docs debt without age when unresolved timestamp is missing', () => {
    const policy = {
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      docsImpactPolicy: 'required',
    }
    const s = state({
      policy,
      run: {
        id: 'run',
        strategy: 'direct',
        docsStatus: 'needs-attention',
        docsDebt: { blocked: 1, oldestBlockedAt: null },
      },
    })
    const requirement = resolveTrackingHealth(s).requirements.find(
      (r) => r.kind === 'documentation'
    )
    expect(requirement?.reason).toBe(
      'Docs debt is open on this Run (1 blocked obligation)'
    )
  })
  it('leaves completion unblocked when docs.gate is unset (default off) even with an open contract requirement', () => {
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
    expect(resolveHardCompletionBlockers(s)).toEqual([])
    expect(resolveResultCompletionBlockers(s, 'completed')).toEqual([])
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
  it('reads the Run snapshotted docs.gate first and falls back to the effective preference', () => {
    const debt = {
      blocked: 1,
      oldestBlockedAt: null,
      contract: 1,
      tier1Unresolved: ['http-route:endpoint:apps/api/invoices'],
    }
    const snapshottedOff = state({
      preferences: [{ key: 'docs.gate', value: 'all' }],
      run: {
        id: 'run',
        strategy: 'direct',
        preferences: [{ key: 'docs.gate', value: 'off' }],
        docsDebt: debt,
      },
    })
    expect(resolveHardCompletionBlockers(snapshottedOff)).toEqual([])

    const fallbackContracts = state({
      preferences: [{ key: 'docs.gate', value: 'contracts' }],
      run: {
        id: 'run',
        strategy: 'direct',
        docsDebt: debt,
      },
    })
    expect(resolveHardCompletionBlockers(fallbackContracts)).toEqual([
      {
        kind: 'docs-gate-contracts',
        ids: ['http-route:endpoint:apps/api/invoices'],
      },
    ])
  })
  it('words docs debt with the contract and behaviour messages', () => {
    const s = state({
      policy: {
        trackingMode: 'standard',
        planPolicy: 'on-demand',
        reportPolicy: 'delegated-only',
        docsImpactPolicy: 'required',
      },
      run: {
        id: 'run',
        strategy: 'direct',
        docsStatus: 'needs-attention',
        docsDebt: {
          blocked: 3,
          oldestBlockedAt: null,
          contract: 1,
          behaviour: 2,
        },
      },
    })
    const reason = resolveTrackingHealth(s).requirements.find(
      (r) => r.kind === 'documentation'
    )?.reason
    expect(reason).toBe(
      `${DOCS_MESSAGES.contractBlocker.replace('{n}', '1')} ${DOCS_MESSAGES.behaviourBlocker.replace('{n}', '2')}`
    )
  })
  it('snapshots advisory enforcement by default and preserves explicit opt-ins', () => {
    const base = {
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      docsImpactPolicy: 'required',
      policyVersion: 2,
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
      version: 2,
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
      policyVersion: 2,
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
    // A legacy Run without a snapshot remains under v1 compatibility even
    // after its Project adopts v2.
    const legacy = state({
      policy: strictProject,
      executions: [worker],
      run: { id: 'run', strategy: 'direct', trackingPolicySnapshot: null },
    })
    expect(kinds(legacy).get('plan')).toBe('not-required')
  })

  it('preserves v1 policy choices and legacy defaults in run snapshots', () => {
    const legacyProject = {
      trackingMode: 'strict',
      planPolicy: 'required',
      reportPolicy: 'all-executions',
      verificationPolicy: 'required',
      docsImpactPolicy: 'required',
      reconciliationPolicy: 'required',
      developmentLinkPolicy: 'when-known',
      policyVersion: 1,
    }
    const s = state({ policy: legacyProject, executions: [worker] })
    // Existing configurable preferences remain intact. New v2 fields use
    // their genuine v1 defaults, independent of migration backfills.
    expect(kinds(s).get('plan')).toBe('missing')
    expect(kinds(s).get('reconciliation')).toBe('pending')
    expect(resolveHardCompletionBlockers(s)).toEqual([])
    const snapshot = buildRunPolicySnapshot(legacyProject)
    expect(snapshot).toEqual({
      version: 1,
      trackingMode: 'strict',
      planPolicy: 'required',
      reportPolicy: 'all-executions',
      verificationPolicy: 'required',
      docsImpactPolicy: 'required',
      docsEnforcementPolicy: 'advisory',
      reconciliationPolicy: 'recommended',
      developmentLinkPolicy: 'when-known',
    })
    const pinned = state({
      policy: { ...legacyProject, policyVersion: 2, trackingMode: 'light' },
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

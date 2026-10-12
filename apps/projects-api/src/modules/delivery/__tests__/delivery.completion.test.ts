import { describe, expect, it } from 'vitest'
import {
  resolveCompletionBlockers,
  resolveHardCompletionBlockers,
  resolveTrackingHealth,
  resolveTrackingRequirements,
  type RunCompletionState,
} from '../delivery.completion.js'

function state(
  overrides: Partial<RunCompletionState> = {}
): RunCompletionState {
  return {
    run: { id: 'run', strategy: 'direct' },
    checks: [],
    criteria: [],
    executions: [],
    reports: [],
    ...overrides,
  }
}
const worker = {
  id: 'worker',
  status: 'completed',
  role: 'implementer',
  parentExecutionId: null,
}
const final = { executionId: 'worker', kind: 'implementation', status: 'final' }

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
    expect(resolveCompletionBlockers(s)).toEqual([])
    const health = resolveTrackingHealth(s)
    expect(health.status).toBe('attention-required')
    expect(
      health.requirements.find((r) => r.kind === 'documentation')?.state
    ).toBe('missing')
  })
  it('permits pending docs as valid terminal tracking state', () => {
    const policy = {
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      docsImpactPolicy: 'required',
    }
    const s = state({
      policy,
      run: { id: 'run', strategy: 'direct', docsStatus: 'pending' },
    })
    expect(resolveHardCompletionBlockers(s)).toEqual([])
    expect(resolveTrackingHealth(s).status).toBe('attention-required')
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
        planPageId: 'p',
        planRevisionId: 'r',
        docsStatus: 'updated',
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

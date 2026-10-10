import { describe, expect, it } from 'vitest'
import {
  resolveCompletionBlockers,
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
const orchestrator = {
  id: 'orchestrator',
  status: 'completed',
  role: 'orchestrator',
  parentExecutionId: null,
}
const final = { executionId: 'worker', kind: 'implementation', status: 'final' }

describe('run completion blockers', () => {
  it('requires a declared documentation outcome only under required policy, and permits pending', () => {
    const policy = {
      trackingMode: 'light',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
      docsImpactPolicy: 'required',
    }
    expect(resolveCompletionBlockers(state({ policy }))).toContainEqual({
      kind: 'documentation',
      ids: ['run'],
    })
    expect(
      resolveCompletionBlockers(
        state({
          policy,
          run: { id: 'run', strategy: 'direct', docsStatus: 'pending' },
        })
      )
    ).toEqual([])
    expect(
      resolveCompletionBlockers(
        state({ policy: { ...policy, docsImpactPolicy: 'ask-on-change' } })
      )
    ).toEqual([])
  })
  it('honors configured plan, verification and report requirements', () => {
    const policy = {
      trackingMode: 'standard',
      planPolicy: 'required',
      reportPolicy: 'delegated-only',
      verificationPolicy: 'required',
    }
    expect(
      resolveCompletionBlockers(state({ policy, executions: [worker] }))
    ).toEqual([
      { kind: 'plan', ids: ['run'] },
      { kind: 'checks', ids: ['run'] },
    ])
    expect(
      resolveCompletionBlockers(
        state({
          policy: { ...policy, reportPolicy: 'all-executions' },
          executions: [worker],
        })
      )
    ).toEqual([
      { kind: 'plan', ids: ['run'] },
      { kind: 'checks', ids: ['run'] },
      { kind: 'reports', ids: ['worker'] },
    ])
  })
  it('blocks active phases and attempts in standard mode, while canceled/skipped are terminal', () => {
    expect(
      resolveCompletionBlockers(
        state({
          steps: [
            { id: 'running', status: 'running' },
            { id: 'canceled', status: 'canceled' },
          ],
          taskAttempts: [
            { id: 'active', status: 'in-progress' },
            { id: 'skipped', status: 'skipped' },
          ],
        })
      )
    ).toEqual([
      { kind: 'steps', ids: ['running'] },
      { kind: 'tasks', ids: ['active'] },
    ])
  })
  it('allows light runs without plans/tasks/reports but still rejects active executions and failed checks', () => {
    const policy = {
      trackingMode: 'light',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
    }
    expect(
      resolveCompletionBlockers(state({ policy, executions: [worker] }))
    ).toEqual([])
    expect(
      resolveCompletionBlockers(
        state({
          policy,
          checks: [{ id: 'failed', status: 'failed' }],
          executions: [{ ...worker, status: 'running' }],
        })
      )
    ).toEqual([
      { kind: 'checks', ids: ['failed'] },
      { kind: 'executions', ids: ['worker'] },
    ])
  })
  it('requires a pinned plan in strict mode', () => {
    const policy = {
      trackingMode: 'strict',
      planPolicy: 'on-demand',
      reportPolicy: 'delegated-only',
    }
    expect(resolveCompletionBlockers(state({ policy }))).toEqual([
      { kind: 'plan', ids: ['run'] },
    ])
    expect(
      resolveCompletionBlockers(
        state({
          policy,
          run: {
            id: 'run',
            strategy: 'direct',
            planPageId: 'page',
            planRevisionId: 'revision',
          },
        })
      )
    ).toEqual([])
  })
  it('collects all independent blocker categories together', () => {
    expect(
      resolveCompletionBlockers(
        state({
          run: { id: 'run', strategy: 'delegated' },
          checks: [{ id: 'check', status: 'failed' }],
          criteria: [{ id: 'criterion', status: 'pending' }],
          executions: [worker, { ...worker, id: 'active', status: 'running' }],
        })
      )
    ).toEqual([
      { kind: 'checks', ids: ['check'] },
      { kind: 'criteria', ids: ['criterion'] },
      { kind: 'executions', ids: ['active'] },
      { kind: 'reports', ids: ['worker'] },
      { kind: 'orchestrator', ids: ['run'] },
    ])
  })
  it.each(['completed', 'failed'])(
    'requires a final report for %s execution',
    (status) => {
      expect(
        resolveCompletionBlockers(
          state({ executions: [{ ...worker, status }] })
        )
      ).toEqual([{ kind: 'reports', ids: ['worker'] }])
    }
  )
  it.each(['completed', 'failed'])(
    'accepts a final report for %s execution',
    (status) => {
      expect(
        resolveCompletionBlockers(
          state({ executions: [{ ...worker, status }], reports: [final] })
        )
      ).toEqual([])
    }
  )
  it.each(['partial', 'superseded'])(
    'does not treat %s as a final report',
    (status) => {
      expect(
        resolveCompletionBlockers(
          state({ executions: [worker], reports: [{ ...final, status }] })
        )
      ).toEqual([{ kind: 'reports', ids: ['worker'] }])
    }
  )
  it.each(['canceled', 'killed', 'quota-exhausted'])(
    'permits unreported %s executions',
    (status) => {
      expect(
        resolveCompletionBlockers(
          state({ executions: [{ ...worker, status }] })
        )
      ).toEqual([])
    }
  )
  it.each(['queued', 'running'])(
    'blocks %s even when a report exists',
    (status) => {
      expect(
        resolveCompletionBlockers(
          state({ executions: [{ ...worker, status }], reports: [final] })
        )
      ).toEqual([{ kind: 'executions', ids: ['worker'] }])
    }
  )
  it('accepts passed/skipped verification and passed/waived criteria', () => {
    expect(
      resolveCompletionBlockers(
        state({
          checks: [
            { id: 'a', status: 'passed' },
            { id: 'b', status: 'skipped' },
          ],
          criteria: [
            { id: 'c', status: 'passed' },
            { id: 'd', status: 'waived' },
          ],
        })
      )
    ).toEqual([])
  })
  it.each(['pending', 'failed'])(
    'blocks %s verification and criteria',
    (status) => {
      expect(
        resolveCompletionBlockers(
          state({
            checks: [{ id: 'check', status }],
            criteria: [{ id: 'criterion', status }],
          })
        )
      ).toEqual([
        { kind: 'checks', ids: ['check'] },
        { kind: 'criteria', ids: ['criterion'] },
      ])
    }
  )
  it('requires an orchestration-kind final report from a recorded orchestrator', () => {
    expect(
      resolveCompletionBlockers(
        state({
          run: { id: 'run', strategy: 'delegated' },
          executions: [orchestrator],
          reports: [
            { executionId: 'orchestrator', kind: 'general', status: 'final' },
          ],
        })
      )
    ).toEqual([{ kind: 'orchestrator', ids: ['orchestrator'] }])
  })
  it('accepts orchestration synthesis with a failed worker final report', () => {
    expect(
      resolveCompletionBlockers(
        state({
          run: { id: 'run', strategy: 'mixed' },
          executions: [
            orchestrator,
            { ...worker, status: 'failed', parentExecutionId: 'orchestrator' },
          ],
          reports: [
            final,
            {
              executionId: 'orchestrator',
              kind: 'orchestration',
              status: 'final',
            },
          ],
        })
      )
    ).toEqual([])
  })
  it('does not infer an orchestrator requirement from independent mixed roots', () => {
    expect(
      resolveCompletionBlockers(
        state({
          run: { id: 'run', strategy: 'mixed' },
          executions: [worker],
          reports: [final],
        })
      )
    ).toEqual([])
  })
  it('does not accept a worker report as orchestrator synthesis', () => {
    expect(
      resolveCompletionBlockers(
        state({
          run: { id: 'run', strategy: 'delegated' },
          executions: [orchestrator, worker],
          reports: [
            { ...final, kind: 'orchestration' },
            { executionId: 'orchestrator', kind: 'general', status: 'final' },
          ],
        })
      )
    ).toEqual([{ kind: 'orchestrator', ids: ['orchestrator'] }])
  })
})

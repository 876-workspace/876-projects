import { describe, expect, it } from 'vitest'

import {
  READY_FOR_REVIEW_WINDOW_SECONDS,
  resolveAgentWorkState,
  type AgentWorkStateInput,
} from './agent-session.work-state.js'

const NOW = 1_800_000_000

function input(overrides: Partial<AgentWorkStateInput> = {}): AgentWorkStateInput {
  return {
    runStatus: 'implementing',
    runCompletedAt: null,
    latestExecution: { id: 'ex_1', status: 'running' },
    activeExecutionIds: new Set(['ex_1']),
    hasOpenDecision: false,
    issueClosedByAgent: false,
    now: NOW,
    ...overrides,
  }
}

describe('resolveAgentWorkState', () => {
  it('is running for a running Execution with fresh presence', () => {
    expect(resolveAgentWorkState(input())).toBe('running')
  })

  it('is running for a queued Execution', () => {
    expect(
      resolveAgentWorkState(
        input({
          latestExecution: { id: 'ex_1', status: 'queued' },
          activeExecutionIds: new Set(),
        })
      )
    ).toBe('running')
  })

  it('is stale for a running Execution whose presence expired', () => {
    expect(
      resolveAgentWorkState(input({ activeExecutionIds: new Set() }))
    ).toBe('stale')
  })

  it('is needs-approval while an open Decision waits on a live Run', () => {
    expect(resolveAgentWorkState(input({ hasOpenDecision: true }))).toBe(
      'needs-approval'
    )
  })

  it.each(['failed', 'killed', 'interrupted', 'quota-exhausted'])(
    'is failed when the latest Execution is %s',
    (status) => {
      expect(
        resolveAgentWorkState(
          input({ latestExecution: { id: 'ex_1', status } })
        )
      ).toBe('failed')
    }
  )

  it('is failed for a failed Run', () => {
    expect(resolveAgentWorkState(input({ runStatus: 'failed' }))).toBe('failed')
  })

  it('is ready-for-review for a recently completed Run the agent closed', () => {
    expect(
      resolveAgentWorkState(
        input({
          runStatus: 'completed',
          runCompletedAt: NOW - 3600,
          issueClosedByAgent: true,
          latestExecution: { id: 'ex_1', status: 'completed' },
        })
      )
    ).toBe('ready-for-review')
  })

  it('drops a completed Run after seven days or when the agent did not close the Issue', () => {
    const completed = {
      runStatus: 'completed',
      latestExecution: { id: 'ex_1', status: 'completed' },
    }
    expect(
      resolveAgentWorkState(
        input({
          ...completed,
          runCompletedAt: NOW - READY_FOR_REVIEW_WINDOW_SECONDS,
          issueClosedByAgent: true,
        })
      )
    ).toBeNull()
    expect(
      resolveAgentWorkState(
        input({ ...completed, runCompletedAt: NOW - 60 })
      )
    ).toBeNull()
  })

  it('is canceled for a canceled Run, whatever else is open', () => {
    expect(
      resolveAgentWorkState(
        input({ runStatus: 'canceled', hasOpenDecision: true })
      )
    ).toBe('canceled')
  })

  it('is empty between Executions', () => {
    expect(resolveAgentWorkState(input({ latestExecution: null }))).toBeNull()
    expect(
      resolveAgentWorkState(
        input({ latestExecution: { id: 'ex_1', status: 'completed' } })
      )
    ).toBeNull()
  })
})

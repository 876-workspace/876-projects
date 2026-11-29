import { describe, expect, it } from 'vitest'
import {
  EXECUTION_STATUSES,
  type ExecutionStatus,
} from '@876/projects/contracts'
import {
  canTransitionExecution,
  executionLifecycleTimestamps,
  isTerminalExecutionStatus,
  runtimeRecoveryClock,
} from '../delivery.lifecycle.js'

const terminal: ExecutionStatus[] = [
  'completed',
  'failed',
  'canceled',
  'quota-exhausted',
  'killed',
  'interrupted',
]

describe('execution lifecycle', () => {
  it('ignores client-supplied start time for recovery eligibility', () => {
    const execution = {
      id: 'execution',
      status: 'running',
      createdAt: 100,
      startedAt: 99999,
      harnessSession: null,
    }
    expect(runtimeRecoveryClock(100, [execution], 100000)).toEqual({
      latestEvidenceAt: 100,
      startupPending: false,
    })
  })
  it.each(EXECUTION_STATUSES)(
    'permits an identical %s status retry',
    (status) => {
      expect(canTransitionExecution(status, status)).toBe(true)
    }
  )

  it.each<ExecutionStatus>([
    'running',
    'canceled',
    'quota-exhausted',
    'killed',
  ])('permits queued → %s', (status) => {
    expect(canTransitionExecution('queued', status)).toBe(true)
  })

  it.each(terminal)('permits running → %s', (status) => {
    expect(canTransitionExecution('running', status)).toBe(true)
  })

  for (const from of terminal) {
    it.each(EXECUTION_STATUSES.filter((to) => to !== from))(
      `refuses ${from} → %s`,
      (to) => {
        expect(canTransitionExecution(from, to)).toBe(false)
      }
    )
  }

  it.each<ExecutionStatus>(['completed', 'failed'])(
    'requires starting queued work before %s',
    (status) => {
      expect(canTransitionExecution('queued', status)).toBe(false)
    }
  )

  it('does not return running work to queued', () => {
    expect(canTransitionExecution('running', 'queued')).toBe(false)
  })

  it.each(EXECUTION_STATUSES)('classifies %s terminality', (status) => {
    expect(isTerminalExecutionStatus(status)).toBe(terminal.includes(status))
  })

  it('treats British-spelled cancelled execution status as terminal', () => {
    expect(isTerminalExecutionStatus('cancelled')).toBe(true)
  })
})

describe('execution timestamps', () => {
  const empty = { startedAt: null, finishedAt: null }
  const timestamp = 100n

  it('automates a running start once', () => {
    expect(
      executionLifecycleTimestamps(empty, { status: 'running' }, timestamp)
    ).toEqual({ startedAt: timestamp })
  })

  it.each(terminal)('finishes %s without fabricating a start', (status) => {
    expect(executionLifecycleTimestamps(empty, { status }, timestamp)).toEqual({
      finishedAt: timestamp,
    })
  })

  it('does not fabricate lifecycle timestamps while queued', () => {
    expect(
      executionLifecycleTimestamps(empty, { status: 'queued' }, timestamp)
    ).toEqual({})
  })

  it('uses explicit historical timestamps where absent', () => {
    expect(
      executionLifecycleTimestamps(
        empty,
        {
          status: 'completed',
          startedAt: 10n,
          finishedAt: 20n,
        },
        timestamp
      )
    ).toEqual({ startedAt: 10n, finishedAt: 20n })
  })

  it.each([null, 500n])(
    'does not clear or overwrite existing timestamps with %s',
    (value) => {
      expect(
        executionLifecycleTimestamps(
          { startedAt: 10n, finishedAt: 20n },
          {
            status: 'completed',
            startedAt: value,
            finishedAt: value,
          },
          timestamp
        )
      ).toEqual({})
    }
  )

  it('automates missing timestamps despite explicit null', () => {
    expect(
      executionLifecycleTimestamps(
        empty,
        {
          status: 'running',
          startedAt: null,
        },
        timestamp
      )
    ).toEqual({ startedAt: timestamp })
  })
})

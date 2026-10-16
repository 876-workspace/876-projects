import { describe, expect, it } from 'vitest'
import {
  executionStatusLabel,
  executionTree,
  isTerminalExecution,
} from './execution-list'
import { liveWork } from '../live-fixtures'

describe('execution topology', () => {
  it('orders real children beneath their parent without inventing an orchestrator', () => {
    const base = liveWork().activeExecutions[0]!
    const rows = executionTree([
      { ...base, id: 'child', parentExecutionId: 'root' },
      { ...base, id: 'peer', parentExecutionId: null },
      { ...base, id: 'root', parentExecutionId: null },
    ])
    expect(rows.map(({ execution, depth }) => [execution.id, depth])).toEqual([
      ['peer', 0],
      ['root', 0],
      ['child', 1],
    ])
  })
  it('renders orphaned or cyclic historical records once each', () => {
    const base = liveWork().activeExecutions[0]!
    const rows = executionTree([
      { ...base, id: 'a', parentExecutionId: 'b' },
      { ...base, id: 'b', parentExecutionId: 'a' },
      { ...base, id: 'orphan', parentExecutionId: 'missing' },
    ])
    expect(new Set(rows.map(({ execution }) => execution.id)).size).toBe(3)
    expect(rows).toHaveLength(3)
  })
})

describe('attempt grouping', () => {
  const base = () => liveWork().activeExecutions[0]!
  it('treats finished and non-running executions as previous attempts', () => {
    expect(isTerminalExecution(base())).toBe(false)
    expect(isTerminalExecution({ ...base(), status: 'queued' })).toBe(false)
    expect(
      isTerminalExecution({ ...base(), status: 'completed', finishedAt: 950 })
    ).toBe(true)
    expect(isTerminalExecution({ ...base(), status: 'failed' })).toBe(true)
    expect(isTerminalExecution({ ...base(), status: 'canceled' })).toBe(true)
    expect(
      isTerminalExecution({ ...base(), status: 'running', finishedAt: 950 })
    ).toBe(true)
  })

  it('prefers the server display state over the raw status', () => {
    expect(
      executionStatusLabel({
        ...base(),
        displayState: {
          state: 'telemetry-lost',
          reasonCode: 'telemetry-lost',
          evidence: [],
        },
      })
    ).toBe('Telemetry lost')
    expect(executionStatusLabel({ ...base(), status: 'queued' })).toBe('Queued')
    expect(executionStatusLabel({ ...base(), status: 'quota-exhausted' })).toBe(
      'Usage exhausted'
    )
  })
})

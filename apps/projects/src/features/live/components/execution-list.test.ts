import { describe, expect, it } from 'vitest'
import { executionTree } from './execution-list'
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
      ['peer', 0], ['root', 0], ['child', 1],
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

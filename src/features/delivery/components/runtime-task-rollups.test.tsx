import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { TaskRollupContract } from '@876/projects/contracts'
import { RuntimeTaskRollups } from './runtime-task-rollups.js'

afterEach(cleanup)

function rollup(overrides: Partial<TaskRollupContract> = {}): TaskRollupContract {
  return {
    object: 'projects.task-rollup',
    id: 'taskrr_1',
    runId: 'imprun_1',
    taskId: 'itask_1',
    executionId: 'agex_1',
    computedAt: 2000,
    windowStart: 1000,
    windowEnd: 2000,
    elapsedMs: 1000000,
    modelMs: 20000,
    toolMs: 10000,
    humanWaitMs: 0,
    quietMs: 910000,
    toolCount: 3,
    failedTools: 1,
    editCount: 2,
    filesTouched: 2,
    tokensIn: 100,
    tokensOut: 200,
    costUsd: 0.0123,
    derived: true,
    ...overrides,
  }
}

describe('RuntimeTaskRollups', () => {
  it('renders derived rollup chips per task', () => {
    render(<RuntimeTaskRollups rollups={[rollup()]} />)
    expect(screen.getByText(/Task segments/)).toBeTruthy()
    expect(screen.getByText(/derived/)).toBeTruthy()
    expect(screen.getByText('itask_1')).toBeTruthy()
    expect(screen.getByText(/3 tools/)).toBeTruthy()
    expect(screen.getByText(/1 failed/)).toBeTruthy()
    expect(screen.getByText(/100 in \/ 200 out/)).toBeTruthy()
  })

  it('renders nothing without rollups', () => {
    const { container } = render(<RuntimeTaskRollups rollups={[]} />)
    expect(container.textContent).toBe('')
  })
})

/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PlanMap } from './plan-map'
import type { PresenceExecution } from './types'

function worker(
  id: string,
  overrides: Partial<PresenceExecution> = {}
): PresenceExecution {
  return {
    id,
    parentId: 'lead',
    depth: 1,
    startedAt: 1,
    finishedAt: null,
    lastActivityAt: 1,
    state: 'live',
    live: true,
    harnessName: 'Codex',
    harnessIconKey: null,
    modelName: null,
    modelIconKey: null,
    title: id,
    todos: [],
    taskCounts: { total: 0, completed: 0, inProgress: 0 },
    role: 'worker',
    reasoning: null,
    currentTask: null,
    ...overrides,
  }
}

describe('PlanMap', () => {
  it('attaches parallel workers to their tasks and reveals worker todos only on expansion', () => {
    render(
      <PlanMap
        now={10}
        todos={[
          {
            id: 'task',
            title: 'Implement feature',
            status: 'in-progress',
            workerIds: ['one', 'two'],
          },
        ]}
        workers={[
          worker('one', {
            todos: [{ id: 'todo', title: 'Worker detail', status: 'pending' }],
          }),
          worker('two'),
        ]}
        attempts={[]}
      />
    )
    const task = screen.getByText('Implement feature').closest('li')!
    expect(within(task).getByText('one')).toBeInTheDocument()
    expect(within(task).getByText('two')).toBeInTheDocument()
    expect(screen.queryByText('Worker detail')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Show todos for one' }))
    expect(screen.getByText('Worker detail')).toBeInTheDocument()
  })
  it('shows prior attempt outcome and the live retry', () => {
    const attempts = [
      {
        issueId: 'issue',
        executionId: 'first',
        number: 1,
        outcome: 'failed' as const,
        briefId: null,
        predecessorBriefId: null,
        continuationReason: null,
      },
      {
        issueId: 'issue',
        executionId: 'second',
        number: 2,
        outcome: null,
        briefId: null,
        predecessorBriefId: null,
        continuationReason: null,
      },
    ]
    render(
      <PlanMap
        now={10}
        todos={[
          {
            id: 'task',
            title: 'Repair',
            status: 'in-progress',
            workerIds: ['first', 'second'],
          },
        ]}
        workers={[
          worker('first', { state: 'ended', live: false, finishedAt: 2 }),
          worker('second'),
        ]}
        attempts={attempts}
      />
    )
    expect(screen.getByText('attempt 1 · failed').parentElement).toHaveClass(
      'opacity-60'
    )
    expect(screen.getByText('attempt 2 · live')).toBeInTheDocument()
  })
  it('marks a newly filed final report as a handoff', () => {
    const todos = [
      {
        id: 'task',
        title: 'Repair',
        status: 'in-progress' as const,
        workerIds: ['one'],
      },
    ]
    const { rerender } = render(
      <PlanMap now={10} todos={todos} workers={[worker('one')]} attempts={[]} />
    )
    rerender(
      <PlanMap
        now={10}
        todos={todos}
        workers={[
          worker('one', {
            state: 'ended',
            live: false,
            report: { title: 'Result', status: 'final' },
          }),
        ]}
        attempts={[]}
      />
    )
    expect(
      screen.getByText('one').closest('.live-delivery-handoff')
    ).toBeInTheDocument()
  })
})

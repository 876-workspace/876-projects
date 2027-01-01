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
    fireEvent.click(
      screen.getByRole('button', { name: 'Show details for one' })
    )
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
        briefRevision: null,
      },
      {
        issueId: 'issue',
        executionId: 'second',
        number: 2,
        outcome: null,
        briefId: null,
        briefRevision: null,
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
    // The attempt line names the attempt only; the row carries the status.
    expect(screen.getByText('attempt 2')).toBeInTheDocument()
    expect(screen.queryByText(/attempt 2 · /)).not.toBeInTheDocument()
    // The replaced attempt collapses into the disclosure.
    expect(screen.queryByText('first')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /1 launch failed/ }))
    expect(screen.getByText(/first/)).toBeInTheDocument()
  })
  it('orders live before attention and folds finished and quiet rows', () => {
    render(
      <PlanMap
        now={10_000}
        todos={[
          {
            id: 'task',
            title: 'Repair',
            status: 'in-progress',
            workerIds: ['dead', 'done', 'bad', 'run'],
          },
        ]}
        workers={[
          worker('dead', {
            state: 'ended',
            live: false,
            startedAt: 9_000,
            finishedAt: 9_040,
          }),
          worker('done', {
            state: 'ended',
            live: false,
            startedAt: 100,
            finishedAt: 1_000,
            outcome: 'completed',
            report: { title: 'R', status: 'final' },
          }),
          worker('bad', {
            state: 'ended',
            live: false,
            startedAt: 100,
            finishedAt: 1_000,
            outcome: 'failed',
            endReason: { reason: 'crashed', detail: null },
          }),
          worker('run', { lastActivityAt: 9_990 }),
        ]}
        attempts={[]}
      />
    )
    const step = screen.getByText('Repair').closest('li')!
    const inStep = (id: string) => within(step).getByText(id)
    expect(
      inStep('run').compareDocumentPosition(inStep('bad')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(within(step).queryByText('done')).not.toBeInTheDocument()
    fireEvent.click(within(step).getByRole('button', { name: '1 finished' }))
    expect(inStep('done')).toBeInTheDocument()
    expect(within(step).queryByText('dead')).not.toBeInTheDocument()
    expect(
      screen.getAllByRole('button', { name: /launch failed/ })
    ).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: /1 launch failed/ }))
    expect(screen.getByText(/dead/)).toBeInTheDocument()
  })
  it('shows plan state as a glyph with screen-reader text, never as a visible label', () => {
    const { container } = render(
      <PlanMap
        now={10}
        todos={[
          { id: 'a', title: 'Done step', status: 'completed' },
          { id: 'b', title: 'Active step', status: 'in-progress' },
          { id: 'c', title: 'Later step', status: 'pending' },
        ]}
        workers={[]}
        attempts={[]}
      />
    )
    const items = container.querySelectorAll('li')
    expect(items).toHaveLength(3)
    expect(items[1].querySelector('.sr-only')).toHaveTextContent('In progress')
    expect(items[2].querySelector('.sr-only')).toHaveTextContent('Not started')
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
    const seen: string[] = []
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      if (!node.parentElement?.closest('.sr-only'))
        seen.push(node.textContent ?? '')
    const visible = seen.join(' ')
    expect(visible).not.toMatch(/pending|in progress|in-progress/i)
  })
  it('shows worker status on the task row when all workers ended and does not keep the step looking active', () => {
    render(
      <PlanMap
        now={100}
        todos={[
          {
            id: 'task-1',
            title: 'Wired API',
            status: 'in-progress',
            workerIds: ['w1'],
          },
        ]}
        workers={[
          worker('w1', {
            state: 'ended',
            live: false,
            outcome: 'failed',
            endReason: { reason: 'usage-limit', detail: 'Rate limit' },
            finishedAt: 50,
          }),
        ]}
        attempts={[]}
      />
    )
    expect(screen.getByText(/Worker ended: Stopped/)).toBeInTheDocument()
    expect(screen.getByText('(Stopped)')).toBeInTheDocument()
  })

  it('keeps a relaunch on the step its failed attempt was on', () => {
    render(
      <PlanMap
        now={600}
        todos={[
          {
            id: 's1',
            title: 'Build the API',
            status: 'in-progress',
            workerIds: ['first'],
          },
        ]}
        workers={[
          worker('first', {
            title: 'First try',
            state: 'ended',
            live: false,
            outcome: 'failed',
            endReason: { reason: 'crashed', detail: null },
            changedPathCount: 2,
            finishedAt: 300,
            supersededBy: 'second',
          }),
          worker('second', { title: 'Second try', startedAt: 400 }),
        ]}
        attempts={[]}
      />
    )
    const step = screen.getByText('Build the API').closest('li')!
    expect(within(step).getByText('Second try')).toBeInTheDocument()
    expect(screen.queryByText('(No worker running)')).toBeNull()
  })

  it('shows a queued worker on its step', () => {
    render(
      <PlanMap
        now={100}
        todos={[
          {
            id: 'task',
            title: 'Repair',
            status: 'in-progress',
            workerIds: ['waits'],
          },
        ]}
        attempts={[]}
        workers={[
          worker('waits', { state: 'inactive', live: false, queued: true }),
        ]}
      />
    )
    const step = screen.getByText('Repair').closest('li')!
    expect(within(step).getByText('waits')).toBeInTheDocument()
  })

  it('folds finished workers on no step behind the line', () => {
    render(
      <PlanMap
        now={100}
        todos={[]}
        attempts={[]}
        workers={[
          worker('live-one', { title: 'Live one' }),
          worker('ended-one', {
            title: 'Ended one',
            state: 'ended',
            live: false,
            outcome: 'completed',
            report: { title: 'Final Report', status: 'final' },
            taskCounts: { total: 1, completed: 1, inProgress: 0 },
            finishedAt: 50,
          }),
        ]}
      />
    )
    expect(screen.getByText('Live one')).toBeInTheDocument()
    expect(screen.queryByText('Ended one')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '1 finished' }))
    expect(screen.getByText('Ended one')).toBeInTheDocument()
  })

  it('keeps a completed step with a crashed agent out of the fold', () => {
    const ended = {
      state: 'ended' as const,
      live: false,
      finishedAt: 50,
      taskCounts: { total: 1, completed: 1, inProgress: 0 },
    }
    render(
      <PlanMap
        now={100}
        todos={[
          {
            id: 'clean',
            title: 'Write the schema',
            status: 'completed',
            workerIds: ['fine'],
          },
          {
            id: 'broken',
            title: 'Build the API',
            status: 'completed',
            workerIds: ['broke'],
          },
          { id: 'next', title: 'Add the screen', status: 'in-progress' },
        ]}
        attempts={[]}
        workers={[
          worker('fine', {
            ...ended,
            outcome: 'completed',
            report: { title: 'Final Report', status: 'final' },
          }),
          worker('broke', {
            ...ended,
            outcome: 'failed',
            endReason: { reason: 'crashed', detail: null },
          }),
        ]}
      />
    )
    expect(screen.queryByText('Write the schema')).toBeNull()
    expect(
      within(screen.getByText('Build the API').closest('li')!).getByText('broke')
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '1 earlier step' }))
    expect(screen.getByText('Write the schema')).toBeInTheDocument()
  })
})

import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { LiveTodos } from './live-todos'

const mocks = vi.hoisted(() => ({ runTasks: vi.fn() }))
vi.mock('@/lib/client/delivery', () => ({
  deliveryClient: { runTasks: mocks.runTasks },
}))
afterEach(cleanup)

it('shows the full current Run todos, marks completions and links issue references', async () => {
  const tasks = Array.from({ length: 7 }, (_, index) => ({
    id: `task-${index}`,
    title: index === 6 ? 'Verify PROJ-619' : `Task ${index}`,
    runAttempt: {
      runId: 'run-1',
      status: index < 3 ? 'completed' : index === 3 ? 'in-progress' : 'pending',
    },
  }))
  mocks.runTasks.mockResolvedValue({
    data: {
      object: 'list',
      data: [
        ...tasks,
        {
          id: 'old',
          title: 'Old attempt',
          runAttempt: { runId: 'other-run', status: 'completed' },
        },
      ],
    },
    error: null,
  })
  render(<LiveTodos runId="run-1" updatedAt={1000} now={1000} />)
  await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(7))
  expect(screen.queryByText('completed')).toBeNull()
  expect(screen.queryByText('pending')).toBeNull()
  expect(screen.queryByText('In progress')).toBeNull()
  expect(screen.getByRole('img', { name: 'In progress' })).toHaveClass(
    'motion-safe:animate-spin'
  )
  expect(screen.getAllByRole('img', { name: 'Completed' })).toHaveLength(3)
  expect(screen.getAllByRole('img', { name: 'Pending' })).toHaveLength(3)
  expect(screen.getByText('Task 0').parentElement).toHaveClass('line-through')
  expect(screen.queryByText('Old attempt')).toBeNull()
  expect(screen.getByRole('link', { name: 'PROJ-619' })).toHaveAttribute(
    'href',
    '/issues/PROJ-619'
  )
})

it('shows a failed todos read rather than claiming there are no tasks', async () => {
  mocks.runTasks.mockResolvedValue({
    data: null,
    error: { message: 'Unavailable' },
  })
  render(<LiveTodos runId="run-1" updatedAt={1000} now={1000} />)
  expect(await screen.findByRole('status')).toHaveTextContent('Unavailable')
  expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
  expect(screen.queryByText('No todos for this run.')).toBeNull()
})

it('identifies agent-maintained progress and discloses newer work activity', async () => {
  mocks.runTasks.mockResolvedValue({
    data: {
      data: [
        {
          id: 'task-1',
          title: 'Deploy',
          runAttempt: { runId: 'run-1', status: 'in-progress' },
        },
      ],
      checklist: {
        source: 'agent',
        syncStatus: 'unavailable',
        lastUpdatedAt: 100,
      },
    },
    error: null,
  })
  render(<LiveTodos runId="run-1" updatedAt={1000} now={1000} />)
  expect(
    await screen.findByText(/Agent-maintained checklist/)
  ).toHaveTextContent('updated')
  expect(screen.getByRole('status')).toHaveTextContent('Work activity is newer')
})

it('discloses degraded native sync while preserving the recorded checklist', async () => {
  mocks.runTasks.mockResolvedValue({
    data: {
      data: [],
      checklist: {
        source: 'native',
        syncStatus: 'degraded',
        lastUpdatedAt: 900,
      },
    },
    error: null,
  })
  render(<LiveTodos runId="run-1" updatedAt={1000} now={1000} />)
  expect(await screen.findByText(/Native checklist sync/)).toBeTruthy()
  expect(screen.getByRole('status')).toHaveTextContent(
    'Checklist sync is unavailable'
  )
})

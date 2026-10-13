import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { LiveChecklist } from './live-checklist'

const mocks = vi.hoisted(() => ({ runTasks: vi.fn() }))
vi.mock('@/lib/client/delivery', () => ({
  deliveryClient: { runTasks: mocks.runTasks },
}))
afterEach(cleanup)

it('shows the full current Run checklist, marks completions and links issue references', async () => {
  const tasks = Array.from({ length: 7 }, (_, index) => ({
    id: `task-${index}`,
    title: index === 6 ? 'Verify PROJ-619' : `Task ${index}`,
    runAttempt: { runId: 'run-1', status: index < 3 ? 'completed' : 'pending' },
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
  render(<LiveChecklist runId="run-1" updatedAt={1000} />)
  await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(7))
  expect(screen.getAllByText('completed')).toHaveLength(3)
  expect(screen.getByText('Task 0').parentElement).toHaveClass('line-through')
  expect(screen.queryByText('Old attempt')).toBeNull()
  expect(screen.getByRole('link', { name: 'PROJ-619' })).toHaveAttribute(
    'href',
    '/issues/PROJ-619'
  )
})

it('shows a failed checklist read rather than claiming there are no tasks', async () => {
  mocks.runTasks.mockResolvedValue({
    data: null,
    error: { message: 'Unavailable' },
  })
  render(<LiveChecklist runId="run-1" updatedAt={1000} />)
  expect(await screen.findByRole('status')).toHaveTextContent('Unavailable')
  expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy()
  expect(screen.queryByText('No checklist items for this run.')).toBeNull()
})

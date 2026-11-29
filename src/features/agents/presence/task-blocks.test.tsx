import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { TaskBlocks } from './task-blocks'

afterEach(cleanup)

it('renders a segment per task with completed and active states', () => {
  render(
    <TaskBlocks
      counts={{ total: 9, completed: 5, inProgress: 1, blocked: 0, failed: 0 }}
    />
  )
  const bar = screen.getByRole('progressbar')
  expect(bar.children).toHaveLength(9)
  expect(bar.children[0]).toHaveClass('bg-good')
  expect(bar.children[5]).toHaveClass(
    'bg-good/40',
    'live-delivery-active-block'
  )
  expect(bar.children[5]).not.toHaveClass('border')
  expect(bar.children[5]).not.toHaveClass('bg-good')
  expect(bar).toHaveAttribute('aria-valuenow', '5')
  expect(bar).toHaveAttribute('aria-valuemax', '9')
})

it('shows only one active segment even for a stale multi-active snapshot', () => {
  render(<TaskBlocks counts={{ total: 5, completed: 1, inProgress: 3 }} />)
  const bar = screen.getByRole('progressbar')
  expect(bar.querySelectorAll('.live-delivery-active-block')).toHaveLength(1)
  expect(bar).toHaveAttribute('aria-valuenow', '1')
})

it('renders all segments for a maximum-size session plan', () => {
  render(<TaskBlocks counts={{ total: 50, completed: 25, inProgress: 1 }} />)
  const bar = screen.getByRole('progressbar')
  expect(bar).toHaveAttribute('data-density', 'steps')
  expect(bar.children).toHaveLength(50)
  expect(bar.querySelectorAll('.bg-good')).toHaveLength(25)
})

it('does not invent a progress indicator when no Tasks exist', () => {
  render(
    <TaskBlocks
      counts={{ total: 0, completed: 0, inProgress: 0, blocked: 0, failed: 0 }}
    />
  )
  expect(screen.queryByRole('progressbar')).toBeNull()
})

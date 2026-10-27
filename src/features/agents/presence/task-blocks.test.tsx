import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { TaskBlocks } from './task-blocks'

afterEach(cleanup)

it('renders proportional solid and active fills on one continuous track', () => {
  render(
    <TaskBlocks
      counts={{ total: 9, completed: 5, inProgress: 1, blocked: 0, failed: 0 }}
    />
  )
  const bar = screen.getByRole('progressbar')
  expect(bar.children[0]).toHaveStyle({ width: `${(5 / 9) * 100}%` })
  expect(bar.children[1]).toHaveClass(
    'border-good',
    'live-delivery-active-block'
  )
  expect(bar.children[1]).not.toHaveClass('bg-good')
  expect(bar).toHaveAttribute('aria-valuenow', '5')
  expect(bar).toHaveAttribute('aria-valuemax', '9')
})

it('shows only one outlined active segment even for a stale multi-active snapshot', () => {
  render(<TaskBlocks counts={{ total: 5, completed: 1, inProgress: 3 }} />)
  const bar = screen.getByRole('progressbar')
  expect(bar.children[0]).toHaveStyle({ width: '20%' })
  expect(bar.children[1]).toHaveStyle({ width: '20%' })
  expect(bar).toHaveAttribute('aria-valuenow', '1')
})

it('keeps large plans to a bounded, tick-free track', () => {
  render(<TaskBlocks counts={{ total: 1000, completed: 500, inProgress: 1 }} />)
  const bar = screen.getByRole('progressbar')
  expect(bar).toHaveAttribute('data-density', 'continuous')
  expect(bar.children).toHaveLength(2)
  expect(bar.children[0]).toHaveStyle({ width: '50%' })
})

it('does not invent a progress indicator when no Tasks exist', () => {
  render(
    <TaskBlocks
      counts={{ total: 0, completed: 0, inProgress: 0, blocked: 0, failed: 0 }}
    />
  )
  expect(screen.queryByRole('progressbar')).toBeNull()
})

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { TaskBlocks } from './task-blocks'

afterEach(cleanup)

it('renders five completed rectangles and four remaining blocks for 5/9', () => {
  render(
    <TaskBlocks
      counts={{ total: 9, completed: 5, inProgress: 1, blocked: 0, failed: 0 }}
    />
  )
  const bar = screen.getByRole('progressbar')
  expect(bar.children).toHaveLength(9)
  expect(
    [...bar.children].filter((block) => block.classList.contains('bg-good'))
  ).toHaveLength(5)
  expect(bar).toHaveAttribute('aria-valuenow', '5')
  expect(bar).toHaveAttribute('aria-valuemax', '9')
})

it('does not invent a progress indicator when no Tasks exist', () => {
  render(
    <TaskBlocks
      counts={{ total: 0, completed: 0, inProgress: 0, blocked: 0, failed: 0 }}
    />
  )
  expect(screen.queryByRole('progressbar')).toBeNull()
})

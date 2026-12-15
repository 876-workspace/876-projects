// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { UsageRing } from './usage-ring'
import { USAGE_FIXTURES } from './usage-fixtures'

afterEach(cleanup)

it('shows the most-used number with an accessible label', () => {
  render(<UsageRing summary={USAGE_FIXTURES.claudeOnTrack} />)
  const ring = screen.getByRole('button', { name: /85% used/ })
  expect(ring.textContent).toContain('85')
  expect(ring.querySelector('[data-tone="warning"]')).not.toBeNull()
  expect(screen.getByTestId('usage-ring-provider')).toBeTruthy()
})

it('colours the ring by how close the limit is', () => {
  const { container, rerender } = render(
    <UsageRing summary={USAGE_FIXTURES.allFresh} />
  )
  expect(container.querySelector('[data-tone="neutral"]')).not.toBeNull()
  rerender(<UsageRing summary={USAGE_FIXTURES.codexRunningOut} />)
  expect(container.querySelector('[data-tone="negative"]')).not.toBeNull()
})

it('shows a dash and a dashed track without a reading', () => {
  const { container } = render(<UsageRing summary={USAGE_FIXTURES.empty} />)
  const ring = screen.getByRole('button', { name: 'Usage: no recent readings' })
  expect(ring.textContent).toContain('–')
  expect(container.querySelector('[data-state="empty"]')).not.toBeNull()
  expect(container.querySelector('[data-testid="usage-ring-arc"]')).toBeNull()
  expect(
    container.querySelector('circle[stroke-dasharray="3 3"]')
  ).not.toBeNull()
})

it('calls onOpen when pressed', () => {
  const onOpen = vi.fn()
  render(<UsageRing summary={USAGE_FIXTURES.allFresh} onOpen={onOpen} />)
  fireEvent.click(screen.getByRole('button'))
  expect(onOpen).toHaveBeenCalledOnce()
})

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { UsageRing } from './usage-ring'
import { USAGE_FIXTURES } from './usage-fixtures'

afterEach(cleanup)

it('calls onOpen when pressed', () => {
  const onOpen = vi.fn()
  render(<UsageRing summary={USAGE_FIXTURES.allFresh} onOpen={onOpen} />)
  fireEvent.click(screen.getByRole('button'))
  expect(onOpen).toHaveBeenCalledOnce()
})

it('pulses without a number while loading and shows a dash after a failure', () => {
  const { container, rerender } = render(
    <UsageRing summary={null} phase="loading" />
  )
  expect(
    screen.getByRole('button', { name: 'Usage: loading' }).textContent
  ).toBe('')
  expect(container.querySelector('[data-state="loading"]')).not.toBeNull()
  rerender(<UsageRing summary={null} phase="failed" />)
  expect(
    screen.getByRole('button', { name: 'Usage could not be loaded' })
      .textContent
  ).toBe('–')
})

it('does not repeat the age of an older reading', () => {
  const summary = {
    ...USAGE_FIXTURES.claudeOnTrack,
    ring: {
      ...USAGE_FIXTURES.claudeOnTrack.ring,
      old: true,
      label: 'Usage: Claude limit 85% used, read 1 hour ago',
    },
  }
  render(<UsageRing summary={summary} old />)
  expect(
    screen.getByRole('button', {
      name: 'Usage: Claude limit 85% used, read 1 hour ago',
    })
  ).toBeTruthy()
})

it.each([7, 85, 100])('writes %i in full', (percent) => {
  render(
    <UsageRing
      summary={{
        ...USAGE_FIXTURES.claudeOnTrack,
        ring: { ...USAGE_FIXTURES.claudeOnTrack.ring, percent },
      }}
    />
  )
  expect(screen.getByRole('button').textContent).toBe(String(percent))
})

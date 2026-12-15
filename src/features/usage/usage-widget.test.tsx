// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { USAGE_FIXTURES, USAGE_NOW } from './usage-fixtures'

const mocks = vi.hoisted(() => ({ hook: vi.fn() }))
vi.mock('./use-usage-summary', () => ({ useUsageSummary: mocks.hook }))
const { UsageWidget } = await import('./usage-widget')

afterEach(cleanup)

it('draws the usage sheet content inline without a ring', () => {
  mocks.hook.mockReturnValue({
    summary: USAGE_FIXTURES.codexRunningOut,
    now: USAGE_NOW,
    timeZone: 'UTC',
    refresh: () => {},
    refreshing: false,
    error: false,
    denied: false,
    loading: false,
  })
  render(<UsageWidget title="AI usage" size="standard" />)
  expect(screen.getByTestId('usage-sheet-headline').textContent).toContain(
    'Codex runs out'
  )
  expect(screen.queryByTestId('usage-ring')).toBeNull()
})

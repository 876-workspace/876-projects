// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { USAGE_FIXTURES, usageState } from './usage-fixtures'

const mocks = vi.hoisted(() => ({ hook: vi.fn() }))
vi.mock('./use-usage-summary', () => ({ useUsageSummary: mocks.hook }))
const { UsageWidget } = await import('./usage-widget')

afterEach(cleanup)

it('draws the usage sheet content inline without a ring', () => {
  mocks.hook.mockReturnValue(
    usageState({ summary: USAGE_FIXTURES.codexRunningOut })
  )
  render(<UsageWidget title="AI usage" size="standard" />)
  expect(screen.getByTestId('usage-sheet-headline').textContent).toContain(
    'Codex runs out'
  )
  expect(screen.queryByTestId('usage-ring')).toBeNull()
  expect(screen.queryByText('Usage')).toBeNull()
  expect(screen.getByText('Most used')).toBeTruthy()
})

it.each([
  ['denied', 'You do not have access to fleet usage.'],
  ['failed', 'Usage could not be loaded.'],
] as const)('explains a %s read', (phase, message) => {
  mocks.hook.mockReturnValue(usageState({ phase }))
  render(<UsageWidget title="AI usage" size="standard" />)
  expect(screen.getByText(message)).toBeTruthy()
})

it('says when no accounts are connected', () => {
  mocks.hook.mockReturnValue(usageState({ summary: USAGE_FIXTURES.empty }))
  render(<UsageWidget title="AI usage" size="standard" />)
  expect(screen.getByText('No AI accounts connected.')).toBeTruthy()
})

it('drops the most-used label at compact size', () => {
  mocks.hook.mockReturnValue(usageState({ summary: USAGE_FIXTURES.fleet }))
  render(<UsageWidget title="AI usage" size="compact" />)
  expect(screen.queryByText('Most used')).toBeNull()
  expect(screen.getByTestId('usage-sheet-account')).toBeTruthy()
})

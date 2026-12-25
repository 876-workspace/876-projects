// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { USAGE_FIXTURES, usageState } from './usage-fixtures'

const mocks = vi.hoisted(() => ({ hook: vi.fn() }))
vi.mock('./use-usage-summary', () => ({ useUsageSummary: mocks.hook }))
const { UsageWidget } = await import('./usage-widget')

afterEach(cleanup)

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

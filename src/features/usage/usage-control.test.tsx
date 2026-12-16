// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { USAGE_FIXTURES, USAGE_NOW } from './usage-fixtures'
import { usageRingVisible } from './usage-visibility'

const mocks = vi.hoisted(() => ({ hook: vi.fn() }))
vi.mock('./use-usage-summary', () => ({ useUsageSummary: mocks.hook }))
const { UsageControl } = await import('./usage-control')

const answer = (summary: unknown) =>
  mocks.hook.mockReturnValue({
    summary,
    now: USAGE_NOW,
    timeZone: 'UTC',
    refresh: () => {},
    refreshing: false,
  })

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

it('renders nothing for a viewer without fleet access', () => {
  answer(null)
  const { container } = render(<UsageControl />)
  expect(container.innerHTML).toBe('')
})

it('renders nothing when there are no accounts', () => {
  answer(USAGE_FIXTURES.empty)
  const { container } = render(<UsageControl />)
  expect(container.innerHTML).toBe('')
})

it('draws a dashed ring when accounts have no fresh reading', () => {
  answer({
    ...USAGE_FIXTURES.signedOut,
    ring: {
      ...USAGE_FIXTURES.signedOut.ring,
      percent: null,
      label: 'Usage: no recent readings',
    },
    accounts: USAGE_FIXTURES.signedOut.accounts.filter(
      (entry) => entry.unavailable
    ),
  })
  render(<UsageControl />)
  expect(
    screen.getByRole('button', { name: 'Usage: no recent readings' })
      .textContent
  ).toContain('–')
})

it('draws the number otherwise', () => {
  answer(USAGE_FIXTURES.claudeOnTrack)
  render(<UsageControl />)
  expect(screen.getByRole('button').textContent).toContain('85')
})

it('shows the ring only with agent access and the preference on', () => {
  const withAgents = [{ entries: [{ href: '/issues' }, { href: '/agents' }] }]
  expect(usageRingVisible(withAgents, true)).toBe(true)
  expect(usageRingVisible(withAgents, false)).toBe(false)
  expect(usageRingVisible([{ entries: [{ href: '/issues' }] }], true)).toBe(
    false
  )
})

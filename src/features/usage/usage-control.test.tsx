// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { USAGE_FIXTURES, USAGE_NOW, usageState } from './usage-fixtures'
import { usageRingVisible } from './usage-visibility'

const mocks = vi.hoisted(() => ({ hook: vi.fn() }))
vi.mock('./use-usage-summary', () => ({ useUsageSummary: mocks.hook }))
const { UsageControl } = await import('./usage-control')

const viewer = { orgId: 'org_1', userId: 'usr_1' }
const answer = (overrides: Parameters<typeof usageState>[0]) =>
  mocks.hook.mockReturnValue(usageState(overrides))
const show = () => render(<UsageControl viewer={viewer} />)

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

it('renders nothing when the server refuses the viewer', () => {
  answer({ phase: 'denied' })
  expect(show().container.innerHTML).toBe('')
})

it('renders nothing when there are no accounts', () => {
  answer({ summary: USAGE_FIXTURES.empty })
  expect(show().container.innerHTML).toBe('')
})

it.each([
  ['loading', 'usage-sheet-loading', 'Usage: loading', { phase: 'loading' }],
  [
    'failed',
    'usage-sheet-failed',
    'Usage could not be loaded',
    { phase: 'failed' },
  ],
  [
    'old',
    'usage-sheet-body',
    'Usage: Claude limit 85% used, read 2 min ago',
    { summary: USAGE_FIXTURES.claudeOnTrack, old: true },
  ],
] as const)(
  'keeps the ring and its sheet while %s',
  async (_name, content, label, state) => {
    answer(state)
    show()
    const ring = screen.getByRole('button', { name: label })
    expect(ring.style.width).toBe('40px')
    fireEvent.click(ring)
    expect(await screen.findByTestId(content)).toBeTruthy()
  }
)

it('mutes an older number instead of hiding it', () => {
  answer({ summary: USAGE_FIXTURES.claudeOnTrack, old: true, now: USAGE_NOW })
  const { container } = show()
  expect(screen.getByRole('button').textContent).toContain('85')
  expect(container.querySelector('[data-muted]')).not.toBeNull()
})

it('draws a dashed ring when accounts have no fresh reading', () => {
  answer({
    summary: {
      ...USAGE_FIXTURES.signedOut,
      ring: USAGE_FIXTURES.empty.ring,
      accounts: USAGE_FIXTURES.signedOut.accounts.filter(
        (entry) => entry.unavailable
      ),
    },
  })
  show()
  expect(
    screen.getByRole('button', { name: 'Usage: no recent readings' })
      .textContent
  ).toContain('–')
})

it('draws the number otherwise', () => {
  answer({ summary: USAGE_FIXTURES.claudeOnTrack })
  const { container } = show()
  expect(container.querySelector('[data-muted]')).toBeNull()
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

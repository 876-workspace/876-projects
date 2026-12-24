// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  USAGE_FIXTURES,
  USAGE_NOW,
  usageAccount,
  usageLimit,
  usageState,
} from './usage-fixtures'
import { UsageSheet } from './usage-sheet'
import { UsageSheetBody } from './usage-sheet-body'

beforeEach(() => {
  window.innerWidth = 1280
})
afterEach(cleanup)

const body = (overrides: Partial<Parameters<typeof UsageSheetBody>[0]> = {}) =>
  render(
    <UsageSheetBody
      summary={USAGE_FIXTURES.fleet}
      now={USAGE_NOW}
      timeZone="UTC"
      {...overrides}
    />
  )
const row = (name: string) =>
  screen
    .getAllByTestId('usage-sheet-row')
    .find((node) => node.textContent?.includes(name))!

describe('content', () => {
  it('shows the most-used account in full', () => {
    body()
    expect(screen.getByTestId('usage-sheet-headline').textContent).toContain(
      'Codex runs out'
    )
    expect(screen.getByRole('heading', { name: 'Most used' })).toBeTruthy()
    const card = screen.getByTestId('usage-sheet-account')
    expect(card.getAttribute('aria-label')).toBe('codex')
    expect(within(card).getByText('92% used')).toBeTruthy()
    expect(card.textContent).toContain('ChatGPT Plus')
    expect(card.textContent).toContain('Resets at 6:00 PM')
    expect(card.textContent).toContain('runs out in 25 min')
  })

  it('groups the other accounts by product, the most used first', () => {
    body()
    const groups = screen.getAllByTestId('usage-sheet-group')
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'Claude',
      'Gemini',
      'Vercel AI Gateway',
      'Other tools',
    ])
    const claude = within(groups[0]!).getAllByTestId('usage-sheet-row')
    expect(claude.map((entry) => entry.textContent)).toEqual([
      expect.stringContaining('claude1'),
      expect.stringContaining('claude2'),
      expect.stringContaining('claude3'),
      expect.stringContaining('claude4'),
    ])
    expect(groups[1]!.textContent).toContain('gemini4Signed out')
    expect(groups[3]!.textContent).toContain('No usage limits')
  })

  it('counts the accounts that were read', () => {
    body()
    expect(screen.getByText('Read 2 min ago · 9 of 10 accounts')).toBeTruthy()
  })

  it('says when the latest request failed', () => {
    body({ refreshFailed: true })
    expect(screen.getByText(/ · Could not refresh$/)).toBeTruthy()
  })

  it('links to the full usage page only when it is available', () => {
    body({ summary: { ...USAGE_FIXTURES.fleet, allUsage: true } })
    expect(
      screen.getByRole('link', { name: 'All usage' }).getAttribute('href')
    ).toBe('/fleet/usage')
    cleanup()
    body({ summary: { ...USAGE_FIXTURES.fleet, allUsage: false } })
    expect(screen.queryByRole('link', { name: 'All usage' })).toBeNull()
  })

  it('shows a single account without a label or groups', () => {
    body({ summary: USAGE_FIXTURES.claudeOnTrack })
    expect(screen.queryByText('Most used')).toBeNull()
    expect(screen.queryAllByTestId('usage-sheet-group')).toHaveLength(0)
    const card = screen.getByTestId('usage-sheet-account')
    expect(within(card).getAllByTestId('usage-sheet-limit')).toHaveLength(3)
    expect(card.textContent).toContain('Resets Sat 3:00 PM')
    expect(screen.getByText('Read 2 min ago · 1 of 1 account')).toBeTruthy()
  })

  it('leaves the most-used card out without a reading', () => {
    body({
      summary: { ...USAGE_FIXTURES.fleet, ring: USAGE_FIXTURES.empty.ring },
    })
    expect(screen.queryByText('Most used')).toBeNull()
    expect(screen.queryByTestId('usage-sheet-account')).toBeNull()
    expect(row('codex')).toBeTruthy()
  })
})

describe('rows', () => {
  it.each(['click', '{Enter}', ' '])(
    'opens and closes with %j',
    async (how) => {
      const user = userEvent.setup()
      body()
      const button = within(row('claude2')).getByRole('button')
      const press = async () => {
        if (how === 'click') return user.click(button)
        button.focus()
        await user.keyboard(how)
      }
      expect(button.getAttribute('aria-expanded')).toBe('false')
      await press()
      expect(button.getAttribute('aria-expanded')).toBe('true')
      expect(document.activeElement).toBe(button)
      expect(within(row('claude2')).getByText('Opus weekly')).toBeTruthy()
      await press()
      expect(button.getAttribute('aria-expanded')).toBe('false')
      expect(within(row('claude2')).queryByText('Opus weekly')).toBeNull()
    }
  )

  it('keeps more than one open', () => {
    body()
    fireEvent.click(within(row('claude1')).getByRole('button'))
    fireEvent.click(within(row('claude2')).getByRole('button'))
    expect(screen.getAllByText('Opus weekly')).toHaveLength(2)
  })

  it('is not a button when there is nothing to open', () => {
    body()
    expect(within(row('OpenCode')).queryByRole('button')).toBeNull()
    expect(within(row('gemini4')).queryByRole('button')).toBeNull()
  })

  it('opens an account that was not read lately to its older reading', () => {
    const old = usageAccount({
      accountRef: 'acct_old',
      name: 'old',
      worstPercent: null,
      unavailable: { reason: 'Not read lately' },
      limits: [
        usageLimit({
          usedPercent: 64,
          status: 'stale',
          readAt: USAGE_NOW - 3 * 3600,
        }),
      ],
    })
    body({
      summary: {
        ...USAGE_FIXTURES.fleet,
        accounts: [...USAGE_FIXTURES.fleet.accounts, old],
      },
    })
    expect(row('Not read lately').textContent).not.toContain('64%')
    fireEvent.click(within(row('Not read lately')).getByRole('button'))
    const limit = within(row('Not read lately')).getByTestId(
      'usage-sheet-limit'
    )
    expect(limit.textContent).toContain('64% used')
    expect(limit.textContent).toContain('Old reading from 3 hours ago')
    expect(limit.querySelector('[data-muted]')).not.toBeNull()
  })

  it('shows a balance for a gateway without a percentage', () => {
    body()
    expect(row('deepseek').textContent).toContain('$12.50 available')
    expect(row('deepseek').querySelector('.ds-meter')).toBeNull()
    fireEvent.click(within(row('deepseek')).getByRole('button'))
    expect(screen.getByTestId('gateway-usage-card')).toBeTruthy()
  })
})

describe('sheet', () => {
  function sheet(overrides: Parameters<typeof usageState>[0]) {
    const anchor = { current: document.createElement('button') }
    document.body.append(anchor.current)
    return render(
      <UsageSheet
        usage={usageState(overrides)}
        open
        onOpenChange={() => {}}
        anchor={anchor}
      />
    )
  }
  const summary = USAGE_FIXTURES.fleet

  it.each([
    ['regular', 1280],
    ['compact', 390],
  ])('has one title on %s screens', async (_name, width) => {
    window.innerWidth = width
    sheet({ summary })
    expect(await screen.findByTestId('usage-sheet-body')).toBeTruthy()
    expect(screen.getAllByText('Usage')).toHaveLength(1)
  })

  it('refreshes from the header, once at a time', async () => {
    const refresh = vi.fn()
    const { unmount } = sheet({ summary, refresh })
    fireEvent.click(
      await screen.findByRole('button', { name: 'Refresh usage' })
    )
    expect(refresh).toHaveBeenCalledOnce()
    unmount()
    sheet({ summary, refresh, refreshing: true })
    const busy = await screen.findByRole('button', { name: 'Refresh usage' })
    expect(busy.getAttribute('aria-busy')).toBe('true')
    fireEvent.click(busy)
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('explains the readings from the header', async () => {
    sheet({ summary })
    const about = await screen.findByRole('button', {
      name: 'About usage readings',
    })
    expect(about.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(about)
    expect(about.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByTestId('usage-sheet-info').textContent).toContain(
      'five minutes'
    )
    fireEvent.click(about)
    expect(screen.queryByTestId('usage-sheet-info')).toBeNull()
  })

  it('shows placeholders while the first summary loads', async () => {
    sheet({ phase: 'loading' })
    expect(await screen.findByTestId('usage-sheet-loading')).toBeTruthy()
  })

  it('offers a retry when usage could not be loaded', async () => {
    const refresh = vi.fn()
    sheet({ phase: 'failed', refresh })
    expect(await screen.findByText('Usage could not be loaded.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('says that usage waits for the connection', async () => {
    sheet({ phase: 'failed', offline: true })
    expect(
      await screen.findByText(
        'You are offline. Usage loads when you reconnect.'
      )
    ).toBeTruthy()
  })
})

// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { USAGE_FIXTURES, USAGE_NOW } from './usage-fixtures'
import { UsageSheetBody } from './usage-sheet-body'

afterEach(cleanup)

const body = (overrides: Partial<Parameters<typeof UsageSheetBody>[0]> = {}) =>
  render(
    <UsageSheetBody
      summary={USAGE_FIXTURES.codexRunningOut}
      now={USAGE_NOW}
      timeZone="UTC"
      {...overrides}
    />
  )

it('shows the headline and the accounts in order', () => {
  body()
  expect(screen.getByTestId('usage-sheet-headline').textContent).toContain(
    'Codex runs out'
  )
  const names = screen
    .getAllByTestId('usage-sheet-account')
    .map((node) => node.getAttribute('aria-label'))
  expect(names).toEqual(['codex', 'claude2'])
  const first = screen.getAllByTestId('usage-sheet-account')[0]!
  expect(within(first).getByText('92% used')).toBeTruthy()
  expect(first.textContent).toContain('runs out in 25 min')
})

it('lists a model limit under its account', () => {
  body({ summary: USAGE_FIXTURES.claudeOnTrack })
  expect(screen.getByText('Opus weekly')).toBeTruthy()
  expect(screen.getByText('Current session')).toBeTruthy()
})

it('filters accounts with a provider chip', () => {
  body()
  fireEvent.click(screen.getByRole('button', { name: /OpenAI/ }))
  expect(screen.getAllByTestId('usage-sheet-account')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'All' }))
  expect(screen.getAllByTestId('usage-sheet-account')).toHaveLength(2)
})

it('shows an unreadable account as one muted line', () => {
  body({ summary: USAGE_FIXTURES.signedOut })
  expect(screen.getByTestId('usage-sheet-unavailable').textContent).toBe(
    'agy · Signed out'
  )
})

it('refreshes from the server and shows how old the reading is', () => {
  const onRefresh = vi.fn()
  body({ onRefresh })
  fireEvent.click(screen.getByRole('button', { name: 'Refresh usage' }))
  expect(onRefresh).toHaveBeenCalledOnce()
  expect(screen.getByText('Read 2 min ago')).toBeTruthy()
})

it('explains where readings come from', () => {
  body()
  fireEvent.click(screen.getByRole('button', { name: 'About usage readings' }))
  expect(screen.getByTestId('usage-sheet-info').textContent).toContain(
    'five minutes'
  )
})

it('links to the full usage page', () => {
  body()
  expect(
    screen.getByRole('link', { name: 'All usage' }).getAttribute('href')
  ).toBe('/fleet/usage')
})

it('drops the full usage link while usage dashboards are off', () => {
  render(
    <UsageSheetBody
      summary={{ ...USAGE_FIXTURES.claudeOnTrack, allUsage: false }}
      now={0}
    />
  )
  expect(screen.queryByRole('link', { name: 'All usage' })).toBeNull()
})

it('opens the popover from the ring on desktop', async () => {
  const { UsageSheet } = await import('./usage-sheet')
  const anchor = { current: document.createElement('button') }
  document.body.append(anchor.current)
  render(
    <UsageSheet
      summary={USAGE_FIXTURES.allFresh}
      now={USAGE_NOW}
      timeZone="UTC"
      open
      onOpenChange={() => {}}
      anchor={anchor}
    />
  )
  expect(await screen.findByTestId('usage-sheet-body')).toBeTruthy()
})

// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import {
  gatewayUsageCard,
  type FleetAccount,
  type UsageLimitReading,
} from '@876/projects/contracts'
import { GatewayUsageCard } from './gateway-usage-card'
import { usageAccount, usageLimit, USAGE_FIXTURES } from './usage-fixtures'
import { UsageSheetBody } from './usage-sheet-body'

afterEach(cleanup)

const NOW = Math.floor(Date.parse('2026-12-19T20:00:00Z') / 1000)
const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000)

const base: UsageLimitReading = {
  harnessKey: 'codex',
  accountRef: 'acct_gateway',
  bucket: 'vercel-gateway',
  windowKind: 'five_hour',
  windowMinutes: 300,
  scope: 'account',
  rawId: 'vercel-gateway:window',
  scopeModel: null,
  unit: 'usd',
  used: 0.0548203608,
  limit: 1,
  usedPercent: 5.48203608,
  state: 'available',
  provenance: 'reader',
  confidence: 'high',
  resetsAt: sec('2026-12-20T00:02:50.423Z'),
  resetsIn: null,
  observedAt: NOW - 180,
  observedOnMachineId: 'm_1',
}
const live: UsageLimitReading[] = [
  base,
  { ...base, bucket: 'vercel-gateway:pass', windowKind: 'monthly', windowMinutes: null, rawId: 'vercel-gateway:pass', limit: 5, usedPercent: 1.096407216, resetsAt: sec('2027-01-19T08:00:00.000Z') },
  { ...base, bucket: 'vercel-gateway:balance', windowKind: 'balance', windowMinutes: null, rawId: 'vercel-gateway:balance', used: null, limit: 0, usedPercent: null, resetsAt: null },
  { ...base, bucket: 'vercel-gateway:total', windowKind: 'total_used', windowMinutes: null, rawId: 'vercel-gateway:total', limit: null, usedPercent: null, resetsAt: null },
]
const cardOf = (windows: UsageLimitReading[], now = NOW) =>
  gatewayUsageCard({ windows, label: 'deepseek', displayName: null } as Pick<FleetAccount, 'windows' | 'label' | 'displayName'>, now)!

it('shows the four rows with percent, amounts, reset in the viewer zone and sync age', () => {
  render(<GatewayUsageCard card={cardOf(live)} now={NOW} timeZone="America/Jamaica" />)
  const card = screen.getByTestId('gateway-usage-card')
  expect(card.textContent).toContain('Vercel AI Gateway')
  expect(card.textContent).toContain('deepseek · Token Pass')
  expect(screen.getByTestId('gateway-usage-state').textContent).toBe('Available')
  const rows = screen.getAllByTestId('gateway-usage-row')
  expect(rows.map((row) => row.getAttribute('data-kind'))).toEqual(['window', 'monthly', 'balance', 'total'])
  const [window, monthly, balance, total] = rows.map((row) => row.textContent ?? '')
  expect(window).toContain('5-hour usage')
  expect(window).toContain('5.5% used')
  expect(window).toContain('$0.9452 left · $0.0548 of $1.00 used')
  // 00:02 UTC on the 20th is 7:02 PM on the 19th in Jamaica, the same day as now.
  expect(window).toContain('Resets 7:02 PM')
  expect(window).toContain('synced 3 min ago')
  expect(monthly).toContain('Monthly allowance')
  expect(monthly).toContain('1.1% used')
  expect(monthly).toContain('$4.95 left · $0.0548 of $5.00 used')
  expect(monthly).toContain('Resets 19 Jan')
  expect(balance).toContain('Gateway credit balance')
  expect(balance).toContain('$0.0000 available')
  expect(total).toContain('Total reported usage')
  expect(total).toContain('$0.0548 used')
  expect(screen.getByTestId('gateway-usage-synced').textContent).toBe('Last synced 3 min ago')
})

it('says a passed reset needs verification rather than showing a refill', () => {
  render(<GatewayUsageCard card={cardOf(live, sec('2026-12-20T00:10:00Z'))} now={sec('2026-12-20T00:10:00Z')} timeZone="UTC" />)
  expect(screen.getByTestId('gateway-usage-state').textContent).toBe('Needs verification')
  const [window] = screen.getAllByTestId('gateway-usage-row')
  expect(window!.textContent).toContain('Reset passed')
  expect(window!.textContent).not.toContain('% used')
  expect(within(window!).queryByRole('meter')).toBeNull()
})

it('shows a passed-reset row as an unknown current allowance with the previous window beside it', () => {
  const now = sec('2026-12-20T00:10:00Z')
  const aged = live.map((row) => ({ ...row, limit: row.windowKind === 'five_hour' ? 1 : row.limit, used: row.windowKind === 'five_hour' ? 1 : row.used, observedAt: now - 300 }))
  const monthly = { ...aged[1]!, resetsAt: now - 60, used: 5 }
  render(<GatewayUsageCard card={cardOf([aged[0]!, monthly], now)} now={now} timeZone="UTC" />)
  const text = screen.getAllByTestId('gateway-usage-row').map((row) => row.textContent ?? '')
  expect(text[0]).toContain('Current allowance unknown')
  expect(text[0]).toContain('Previous window: $1.00 of $1.00 used')
  expect(text[0]).toContain('Reset passed · waiting for a new reading · synced 5 min ago')
  expect(text[1]).toContain('Previous month: $5.00 of $5.00 used')
  expect(text[1]).toContain('Current allowance unknown')
  expect(document.body.textContent).not.toContain('reading again')
  expect(document.body.textContent).not.toContain('left')
})

it('shows a window with a limit and no used amount as not reported, needing verification', () => {
  const partial = { ...base, used: null, usedPercent: null }
  render(<GatewayUsageCard card={cardOf([partial])} now={NOW} timeZone="UTC" />)
  expect(screen.getByTestId('gateway-usage-state').textContent).toBe('Needs verification')
  const [row] = screen.getAllByTestId('gateway-usage-row')
  expect(row!.textContent).toContain('Usage not reported')
  expect(row!.textContent).not.toContain('% used')
  expect(within(row!).queryByRole('meter')).toBeNull()
})

it('shows a stale reading with when it last synced', () => {
  const old = live.map((row) => ({ ...row, observedAt: NOW - 2 * 3600, resetsAt: row.resetsAt === null ? null : row.resetsAt + 86400 * 40 }))
  render(<GatewayUsageCard card={cardOf(old)} now={NOW} timeZone="UTC" />)
  expect(screen.getByTestId('gateway-usage-state').textContent).toBe('Old reading')
  expect(screen.getByTestId('gateway-usage-synced').textContent).toBe('Last synced 2 hours ago')
})

it('shows only the balance rows without a pass', () => {
  render(<GatewayUsageCard card={cardOf(live.slice(2))} now={NOW} timeZone="UTC" />)
  expect(screen.getByTestId('gateway-usage-card').textContent).toContain('AI Gateway credits')
  expect(screen.getAllByTestId('gateway-usage-row')).toHaveLength(2)
})

it('replaces the generic limit rows in the usage popover', () => {
  const gateway = cardOf(live)
  const account = usageAccount({
    accountRef: 'acct_gateway',
    name: 'deepseek',
    harnessKey: 'codex',
    productName: 'Codex',
    planName: 'Token Pass',
    limits: [usageLimit({ key: 'gw:window', title: '5-hour', usedPercent: 5 })],
    gateway,
  })
  render(
    <UsageSheetBody
      summary={{ ...USAGE_FIXTURES.allFresh, accounts: [account] }}
      now={NOW}
      timeZone="UTC"
    />
  )
  expect(screen.getAllByTestId('gateway-usage-card')).toHaveLength(1)
  expect(screen.queryByTestId('usage-sheet-limit')).toBeNull()
})

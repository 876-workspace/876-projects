'use client'

import Link from 'next/link'
import { formatAgo, type FleetUsageAccount } from '@876/projects/contracts'
import { GroupedListSection } from '@/design-system/navigation/grouped-list'
import type { UsageSummaryResponse } from '@/types/usage'
import { UsageAccountCard, type UsageClock } from './usage-account-card'
import { UsageAccountRow } from './usage-account-row'

const CARD = 'bg-panel border-line rounded-card text-body text-fg border p-4'

type Group = { name: string; accounts: FleetUsageAccount[] }

const byUse = (a: FleetUsageAccount, b: FleetUsageAccount) =>
  (b.worstPercent ?? -1) - (a.worstPercent ?? -1) ||
  a.name.localeCompare(b.name)

/** Accounts by product, the most used first, then the tools without limits. */
function groupAccounts(accounts: readonly FleetUsageAccount[]): Group[] {
  const products = new Map<string, FleetUsageAccount[]>()
  for (const account of accounts) {
    if (account.unlimited) continue
    const members = products.get(account.productName) ?? []
    products.set(account.productName, [...members, account])
  }
  const groups = [...products]
    .map(([name, members]) => ({ name, accounts: members.sort(byUse) }))
    .sort(
      (a, b) =>
        (b.accounts[0]?.worstPercent ?? -1) -
          (a.accounts[0]?.worstPercent ?? -1) || a.name.localeCompare(b.name)
    )
  const tools = accounts.filter((account) => account.unlimited)
  return tools.length > 0
    ? [...groups, { name: 'Other tools', accounts: tools }]
    : groups
}

function footerText(
  { newestReadingAt, counts }: UsageSummaryResponse,
  now: number,
  refreshFailed: boolean
): string {
  const parts = [
    newestReadingAt !== null
      ? `Read ${formatAgo(newestReadingAt, now)}`
      : 'No readings yet',
  ]
  if (counts.total > 0)
    parts.push(
      `${counts.read} of ${counts.total} account${counts.total === 1 ? '' : 's'}`
    )
  if (refreshFailed) parts.push('Could not refresh')
  return parts.join(' · ')
}

/**
 * The sheet's content: the headline, the most-used account in full, every
 * other account as a row under its product, and when usage was read. Shared by
 * the phone sheet, the desktop popover and the Home tile, which each bring
 * their own header.
 */
export function UsageSheetBody({
  summary,
  now,
  timeZone,
  old = false,
  refreshFailed = false,
  about = false,
  compact = false,
}: {
  summary: UsageSummaryResponse
  now: number
  timeZone?: string
  /** The summary is an earlier one; see `UsageSummaryState.old`. */
  old?: boolean
  /** The latest request failed, so the summary is an earlier one. */
  refreshFailed?: boolean
  /** Explain where readings come from. */
  about?: boolean
  /** Leave out the label over the most-used account. */
  compact?: boolean
}) {
  const clock: UsageClock = { now, timeZone, old }
  const { accounts, ring } = summary
  const only = accounts.length === 1 ? accounts[0] : undefined
  const mostUsed =
    only ?? accounts.find((account) => account.accountRef === ring.accountRef)
  const groups = groupAccounts(
    accounts.filter((account) => account !== mostUsed)
  )
  return (
    <div data-testid="usage-sheet-body" className="flex min-w-0 flex-col gap-4">
      {about ? (
        <p data-testid="usage-sheet-info" className={CARD}>
          Readings come from the machines that use each account, about every
          five minutes. Percentages are what the provider reports.
        </p>
      ) : null}
      <p data-testid="usage-sheet-headline" className={CARD}>
        {summary.headline}
      </p>
      {mostUsed ? (
        <div className="flex min-w-0 flex-col gap-1.5">
          {only || compact ? null : (
            <h2 className="text-small text-fg-muted px-4 font-medium">
              Most used
            </h2>
          )}
          <UsageAccountCard account={mostUsed} clock={clock} />
        </div>
      ) : null}
      {groups.map((group) => (
        <GroupedListSection
          key={group.name}
          label={group.name}
          aria-label={group.name}
          data-testid="usage-sheet-group"
        >
          {group.accounts.map((account) => (
            <UsageAccountRow
              key={account.accountRef}
              account={account}
              clock={clock}
            />
          ))}
        </GroupedListSection>
      ))}
      <footer className="text-fg-muted text-caption flex items-center justify-between gap-2 px-4">
        <span>{footerText(summary, now, refreshFailed)}</span>
        {summary.allUsage ? (
          <Link
            href="/fleet/usage"
            className="text-fg shrink-0 hover:underline"
          >
            All usage
          </Link>
        ) : null}
      </footer>
    </div>
  )
}

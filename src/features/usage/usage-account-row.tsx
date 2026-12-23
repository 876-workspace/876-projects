'use client'

import { useId, useState } from 'react'
import {
  formatUsdAmount,
  usedTone,
  type FleetUsageAccount,
} from '@876/projects/contracts'
import { ChevronRight } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import {
  UsageAccountLimits,
  UsageAccountMark,
  type UsageClock,
} from './usage-account-card'
import { UsedMeter } from './used-meter'

const ROW =
  'flex w-full min-h-(--console-list-row) items-center gap-3 px-4 py-2'

/** The row's one percentage: the worst fresh limit, else the worst older one. */
function rowPercent(account: FleetUsageAccount) {
  if (account.worstPercent !== null)
    return { percent: account.worstPercent, old: false }
  const older = account.limits
    .filter((limit) => limit.scopeModel === null)
    .flatMap((limit) => limit.usedPercent ?? [])
  return older.length > 0 ? { percent: Math.max(...older), old: true } : null
}

/** What stands in for the meter when there is no percentage. */
function rowNote(account: FleetUsageAccount): string {
  if (account.unlimited) return 'No usage limits'
  if (account.unavailable) return account.unavailable.reason
  const balance = account.gateway?.rows.find((row) => row.kind === 'balance')
  if (balance && balance.remaining !== null)
    return `${formatUsdAmount(balance.remaining)} available`
  return 'No percentage'
}

function RowContent({
  account,
  clock,
}: {
  account: FleetUsageAccount
  clock: UsageClock
}) {
  const shown =
    account.unlimited || account.unavailable ? null : rowPercent(account)
  return (
    <>
      <UsageAccountMark account={account} />
      <span className="flex min-w-0 flex-1 items-baseline gap-2">
        <span
          className={cn(
            'text-body min-w-0 truncate font-medium',
            account.unavailable ? 'text-fg-muted' : 'text-fg'
          )}
        >
          {account.name}
        </span>
        {account.planName ? (
          <span className="text-fg-muted text-small min-w-0 shrink-999 truncate">
            {account.planName}
          </span>
        ) : null}
      </span>
      {shown ? (
        <>
          <span className="flex w-16 shrink-0">
            <UsedMeter
              usedPercent={shown.percent}
              tone={usedTone(shown.percent)}
              muted={clock.old || shown.old}
            />
          </span>
          <span className="text-fg text-small w-10 shrink-0 text-right tabular-nums">
            {shown.percent}%<span className="sr-only"> used</span>
          </span>
        </>
      ) : (
        <span className="text-fg-muted text-small shrink-0">
          {rowNote(account)}
        </span>
      )}
    </>
  )
}

/**
 * One account as a row of its group. Pressing it opens the account's limits
 * in place; a row with nothing to open is not a button.
 */
export function UsageAccountRow({
  account,
  clock,
}: {
  account: FleetUsageAccount
  clock: UsageClock
}) {
  const [open, setOpen] = useState(false)
  const panel = useId()
  const opens =
    !account.unlimited &&
    (account.unavailable
      ? account.limits.some((limit) => limit.usedPercent !== null)
      : account.limits.length > 0)
  if (!opens)
    return (
      <li data-testid="usage-sheet-row" className={ROW}>
        <RowContent account={account} clock={clock} />
      </li>
    )
  return (
    <li data-testid="usage-sheet-row">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        onClick={() => setOpen((shown) => !shown)}
        className={cn(
          ROW,
          'hover:bg-hover active:bg-hover text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) focus-visible:ring-inset'
        )}
      >
        <RowContent account={account} clock={clock} />
        <ChevronRight
          aria-hidden
          className={cn(
            'text-fg-muted size-4 shrink-0 transition-transform motion-reduce:transition-none',
            open && 'rotate-90'
          )}
        />
      </button>
      {open ? (
        <div id={panel} className="px-4 pt-2 pb-4">
          <UsageAccountLimits account={account} clock={clock} />
        </div>
      ) : null}
    </li>
  )
}

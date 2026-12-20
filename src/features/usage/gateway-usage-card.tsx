import {
  formatAgo,
  formatUsdAmount,
  formatWhen,
  usedTone,
  type GatewayUsageCard as GatewayUsageCardData,
  type GatewayUsageRow,
  type GatewayUsageState,
} from '@876/projects/contracts'
import { FleetBadge, type FleetTone } from '@/features/fleet/fleet-badge'
import { cn } from '@/lib/utils'
import { UsedMeter } from './used-meter'

const STATE: Record<GatewayUsageState, { label: string; tone: FleetTone }> = {
  available: { label: 'Available', tone: 'good' },
  exhausted: { label: 'Limit reached', tone: 'bad' },
  'needs-verification': { label: 'Needs verification', tone: 'warn' },
  unreadable: { label: 'Last read failed', tone: 'warn' },
  stale: { label: 'Old reading', tone: 'neutral' },
}

/** Under 0.1% reads `<0.1%`, so a started allowance never shows as unused. */
export function formatGatewayPercent(percent: number): string {
  if (percent > 0 && percent < 0.1) return '<0.1%'
  return `${percent.toFixed(1)}%`
}

/** True when the row's reset has passed, so its figures belong to a window that is over. */
function resetPassed(row: GatewayUsageRow, now: number): boolean {
  return row.resetsAt !== null && row.resetsAt <= now
}

function rowNumbers(row: GatewayUsageRow, now: number): string {
  if (resetPassed(row, now)) return 'Current allowance unknown'
  if (row.unknown) return 'Usage not reported'
  if (row.kind === 'balance')
    return row.remaining === null ? 'No balance reported' : `${formatUsdAmount(row.remaining)} available`
  if (row.kind === 'total')
    return row.used === null ? 'No usage reported' : `${formatUsdAmount(row.used)} used`
  if (row.used === null || row.limit === null)
    return row.remaining === null ? 'No amounts reported' : `${formatUsdAmount(row.remaining)} left`
  return `${formatUsdAmount(row.remaining ?? 0)} left · ${formatUsdAmount(row.used)} of ${formatUsdAmount(row.limit)} used`
}

/** What the window that ended had used, for a row whose reset has passed. */
function previousWindow(row: GatewayUsageRow, now: number): string | null {
  if (!resetPassed(row, now) || row.used === null || row.limit === null) return null
  const label = row.kind === 'monthly' ? 'Previous month' : 'Previous window'
  return `${label}: ${formatUsdAmount(row.used)} of ${formatUsdAmount(row.limit)} used`
}

function rowTiming(
  row: GatewayUsageRow,
  now: number,
  timeZone: string | undefined
): string {
  const parts: string[] = []
  if (resetPassed(row, now))
    parts.push('Reset passed · waiting for a new reading')
  else if (row.resetsAt !== null)
    parts.push(
      `${row.exhausted ? 'Opens' : 'Resets'} ${formatWhen(row.resetsAt, now, timeZone)}`
    )
  if (row.status === 'unreadable') parts.push('Last read failed')
  if (row.status === 'stale') parts.push('Old reading')
  parts.push(`synced ${formatAgo(row.observedAt, now)}`)
  const text = parts.join(' · ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function GatewayRow({
  row,
  now,
  timeZone,
}: {
  row: GatewayUsageRow
  now: number
  timeZone: string | undefined
}) {
  const percent = resetPassed(row, now) || row.unknown ? null : row.usedPercent
  const previous = previousWindow(row, now)
  return (
    <li
      data-testid="gateway-usage-row"
      data-kind={row.kind}
      className="min-w-0 py-1.5"
    >
      <div className="flex min-w-0 items-center justify-between gap-3">
        <span className="text-fg text-small min-w-0 truncate">{row.title}</span>
        <span className="text-fg text-small shrink-0 font-medium tabular-nums">
          {row.exhausted
            ? 'Limit reached'
            : percent === null
              ? null
              : `${formatGatewayPercent(percent)} used`}
        </span>
      </div>
      {percent !== null ? (
        <div className="flex pt-1">
          <UsedMeter
            usedPercent={percent}
            tone={row.exhausted ? 'negative' : usedTone(percent)}
            label={`${row.title}: ${formatGatewayPercent(percent)} used`}
          />
        </div>
      ) : null}
      <p className="text-fg-muted text-caption pt-1 tabular-nums">
        {rowNumbers(row, now)}
      </p>
      {previous ? (
        <p className="text-fg-muted text-caption tabular-nums">{previous}</p>
      ) : null}
      <p className="text-fg-muted text-caption tabular-nums">
        {rowTiming(row, now, timeZone)}
      </p>
    </li>
  )
}

/**
 * One Vercel AI Gateway account: the rolling window, the monthly allowance,
 * the credit balance and the total reported usage as four separate rows, each
 * with its percent, what is left, used of limit, when it resets in the
 * viewer's time zone and when it was last read.
 */
export function GatewayUsageCard({
  card,
  now,
  timeZone,
  className,
}: {
  card: GatewayUsageCardData
  now: number
  timeZone?: string
  className?: string
}) {
  const state = STATE[card.state]
  return (
    <section
      data-testid="gateway-usage-card"
      aria-label={`${card.title}: ${card.accountName}`}
      className={cn('flex min-w-0 flex-col gap-1', className)}
    >
      <header className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="text-fg text-small min-w-0 truncate font-medium">
          {card.title}
        </h3>
        <span className="text-fg-muted text-caption min-w-0 truncate">
          {card.accountName} · {card.label}
        </span>
        <FleetBadge tone={state.tone} data-testid="gateway-usage-state">
          {state.label}
        </FleetBadge>
      </header>
      <ul className="divide-divider divide-y">
        {card.rows.map((row) => (
          <GatewayRow key={row.kind} row={row} now={now} timeZone={timeZone} />
        ))}
      </ul>
      <p
        data-testid="gateway-usage-synced"
        className="text-fg-muted text-caption tabular-nums"
      >
        {card.syncedAt === null
          ? 'Not synced yet'
          : `Last synced ${formatAgo(card.syncedAt, now)}`}
      </p>
    </section>
  )
}

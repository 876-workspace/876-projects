import {
  formatAgo,
  formatClock,
  formatWhen,
  type FleetUsageAccount,
  type FleetUsageLimit,
} from '@876/projects/contracts'
import { AiBrandIcon, HarnessMark } from '@/ai/branding/react/ai-brand-icon'
import { providerIdentity } from '@/features/fleet/fleet-view-model'
import { cn } from '@/lib/utils'
import { GatewayUsageCard } from './gateway-usage-card'
import { UsageLimitBlock } from './usage-limit-block'

export type UsageClock = {
  now: number
  timeZone?: string
  /** The whole summary is an earlier one, so every number in it is old. */
  old?: boolean
}

/** `at 6:00 PM` today, else `in 25 min`, `Wed 3:00 AM` or `16 Dec`. */
function whenPhrase(at: number, { now, timeZone }: UsageClock): string {
  const when = formatWhen(at, now, timeZone)
  return when === formatClock(at, timeZone) ? `at ${when}` : when
}

function limitDetail(limit: FleetUsageLimit, clock: UsageClock): string {
  const parts: string[] = []
  if (limit.status === 'stale')
    parts.push(`Old reading from ${formatAgo(limit.readAt, clock.now)}`)
  if (limit.status === 'unreadable')
    parts.push(
      `Last read failed, showing ${formatAgo(limit.readAt, clock.now)}`
    )
  if (limit.resetsAt !== null && limit.resetsAt > clock.now)
    parts.push(
      `${limit.usedPercent === 100 ? 'Opens' : 'Resets'} ${whenPhrase(limit.resetsAt, clock)}`
    )
  if (limit.runsOutAt !== null)
    parts.push(`runs out ${whenPhrase(limit.runsOutAt, clock)}`)
  return parts.join(' · ')
}

function limitShare({ usedPercent }: FleetUsageLimit): string {
  if (usedPercent === null) return 'No percentage'
  return usedPercent === 100 ? 'Limit reached' : `${usedPercent}% used`
}

/** Every limit of one account, or the gateway's own rows. */
export function UsageAccountLimits({
  account,
  clock,
}: {
  account: FleetUsageAccount
  clock: UsageClock
}) {
  if (account.gateway)
    return (
      <GatewayUsageCard
        card={account.gateway}
        now={clock.now}
        timeZone={clock.timeZone}
      />
    )
  return (
    <ul className="divide-divider flex flex-col divide-y">
      {account.limits.map((limit) => (
        <li
          key={limit.key}
          data-testid="usage-sheet-limit"
          className="min-w-0 py-4 first:pt-0 last:pb-0"
        >
          <UsageLimitBlock
            title={limit.title}
            share={limitShare(limit)}
            percent={limit.usedPercent}
            tone={limit.tone}
            muted={clock.old || limit.status !== 'fresh'}
          >
            {limitDetail(limit, clock)}
          </UsageLimitBlock>
        </li>
      ))}
    </ul>
  )
}

export function UsageAccountMark({ account }: { account: FleetUsageAccount }) {
  if (account.harnessKey) return <HarnessMark harness={account.harnessKey} />
  const provider = providerIdentity(account.providerKey)
  return (
    <AiBrandIcon iconKey={provider.iconKey} name={provider.name} size={16} />
  )
}

/** One account in full: who it is, then each limit with its bar and reset. */
export function UsageAccountCard({
  account,
  clock,
  className,
}: {
  account: FleetUsageAccount
  clock: UsageClock
  className?: string
}) {
  const note =
    account.unavailable?.reason ??
    (account.unlimited ? 'No usage limits' : null)
  const hasLimits = account.limits.length > 0 || Boolean(account.gateway)
  return (
    <section
      data-testid="usage-sheet-account"
      aria-label={account.name}
      className={cn(
        'bg-panel border-line rounded-card flex min-w-0 flex-col gap-4 border p-4',
        className
      )}
    >
      <header className="flex min-w-0 items-center gap-2">
        <UsageAccountMark account={account} />
        <span className="text-fg text-body min-w-0 truncate font-medium">
          {account.name}
        </span>
        {account.planName ? (
          <span className="text-fg-muted text-small ml-auto min-w-0 shrink-999 truncate">
            {account.planName}
          </span>
        ) : null}
      </header>
      {note ? <p className="text-fg-muted text-small">{note}</p> : null}
      {hasLimits ? (
        <UsageAccountLimits account={account} clock={clock} />
      ) : null}
    </section>
  )
}

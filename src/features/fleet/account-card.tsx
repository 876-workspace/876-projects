import type { FleetAccount, FleetStatus } from '@876/projects/contracts'
import { resolveAiIdentity } from '@876/projects/shared/ai-branding/identity'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { Card, CardContent } from '@/design-system/data/card'
import { AccountKeepAliveSettings } from './account-keepalive-settings'
import { FleetBadge } from './fleet-badge'
import { machineLabel } from './fleet-model'
import {
  accountHarnessKey,
  accountStatusChip,
  formatAge,
  freshnessOf,
  remainingTone,
  sparklinePath,
  windowTitle,
  windowUsages,
  type WindowUsage,
} from './fleet-view-model'

/** `2h47m` reads as one word on a phone; `2h 47m` does not. */
const spaced = (duration: string) => duration.replace(/([dh])(\d)/, '$1 $2')

function Sparkline({ values, label }: { values: number[]; label: string }) {
  const path = sparklinePath(values)
  if (!path) return null
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      className="text-data hidden h-4 w-16 shrink-0 md:block"
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function WindowRow({ window }: { window: WindowUsage }) {
  const title = windowTitle(window.name)
  const reset = window.resetText ? spaced(window.resetText) : null
  // Why a window can't be read (sign-in, rate limit) is worth keeping.
  const problem = window.status.startsWith('unreadable: ')
    ? window.status.slice('unreadable: '.length)
    : null
  const remaining = window.remainingPercent

  if (remaining === null)
    return (
      <li
        data-testid="usage-window"
        className="text-fg-muted text-caption py-1 tabular-nums"
      >
        {[title, reset ? `resets in ${reset}` : 'no reading yet', problem]
          .filter(Boolean)
          .join(' · ')}
      </li>
    )

  const detail = [reset ? `Resets in ${reset}` : null, problem]
    .filter(Boolean)
    .join(' · ')
  const tone = remainingTone(remaining)
  return (
    <li data-testid="usage-window" className="min-w-0 py-1">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="text-fg text-small w-20 shrink-0 truncate"
          title={title}
        >
          {title}
        </span>
        <div
          aria-hidden="true"
          data-tone={tone}
          className="ds-meter h-1.5 min-w-0 flex-1"
        >
          <div
            className="h-full rounded-(--console-radius-pill) bg-(--tone)"
            style={{ width: `${Math.min(100, remaining)}%` }}
          />
        </div>
        <Sparkline values={window.history} label={`${title} change history`} />
        <span className="text-fg text-small w-16 shrink-0 text-right font-medium tabular-nums">
          {remaining}% left
        </span>
      </div>
      {detail ? (
        <p className="text-fg-muted text-caption tabular-nums">{detail}</p>
      ) : null}
    </li>
  )
}

/** Where the account lives and who last read it, on one line. */
function footerText(
  account: FleetAccount,
  machines: FleetStatus['machines'],
  now: number
): string {
  const label = (id: string) => machineLabel(machines, id)
  const { observedAt } = freshnessOf(account, now)
  const age = observedAt === null ? null : `${formatAge(now - observedAt)} ago`
  const where =
    account.machines.length === 0
      ? 'No machine has this account'
      : account.machines.map(label).join(', ')
  let read: string
  if (account.collector)
    read = ['read by', label(account.collector.machineId), age]
      .filter(Boolean)
      .join(' ')
  else if (account.kind === 'api')
    read = age ? `reported by usage ${age}` : 'reported by usage'
  else read = age ? `read ${age}` : 'no machine is reading it'
  return `${where} · ${read}`
}

export function AccountCard({
  account,
  machines,
  now,
}: {
  account: FleetAccount
  machines: FleetStatus['machines']
  now: number
}) {
  const harness = resolveAiIdentity({
    harness: accountHarnessKey(account),
  }).harness
  const name = account.displayName || account.label
  const subtitle = [
    account.planLabel,
    name === account.label ? null : account.label,
  ]
    .filter(Boolean)
    .join(' · ')
  const chip = accountStatusChip(account, now)
  const windows = windowUsages(account, now)
  const footer = footerText(account, machines, now)

  return (
    <Card size="sm" className="h-full py-3 data-[size=sm]:py-3">
      <CardContent>
        <article
          aria-label={`Account ${account.label}`}
          className="flex h-full min-w-0 flex-col gap-1"
        >
          <header className="flex min-w-0 items-center gap-2">
            <span className="flex shrink-0" title={harness.name}>
              <AiBrandIcon
                iconKey={harness.iconKey}
                name={harness.name}
                size={24}
              />
              <span className="sr-only">{harness.name}</span>
            </span>
            <h3 className="text-fg text-body min-w-0 truncate font-medium">
              {name}
            </h3>
            {subtitle ? (
              <span className="text-fg-muted text-caption min-w-0 flex-1 truncate">
                {subtitle}
              </span>
            ) : null}
            {chip ? (
              <span className="ml-auto shrink-0">
                <FleetBadge tone={chip.tone} data-testid="status-chip">
                  {chip.label}
                </FleetBadge>
              </span>
            ) : null}
          </header>
          {windows.length === 0 ? (
            <p className="text-fg-muted text-caption py-1">No reading yet</p>
          ) : (
            <ul className="divide-divider divide-y">
              {windows.map((window) => (
                <WindowRow key={window.key} window={window} />
              ))}
            </ul>
          )}
          <p
            className="text-fg-muted text-caption mt-auto truncate"
            data-testid="account-footer"
            title={footer}
          >
            {footer}
          </p>
          <AccountKeepAliveSettings
            accountRef={account.accountRef}
            accountName={name}
            harness={accountHarnessKey(account)}
          />
        </article>
      </CardContent>
    </Card>
  )
}

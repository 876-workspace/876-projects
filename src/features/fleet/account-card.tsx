import Link from 'next/link'
import type { FleetAccount, FleetStatus } from '@876/projects/contracts'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { Card, CardContent } from '@/design-system/data/card'
import { AccountKeepAliveSettings } from './account-keepalive-settings'
import { FleetBadge } from './fleet-badge'
import { machineLabel } from './fleet-model'
import {
  accountHarnessKey,
  accountStatusChip,
  formatAge,
  formatPlanMonthlyPrice,
  freshnessOf,
  planCatalogHref,
  providerIdentity,
  remainingTone,
  sparklinePath,
  windowTitle,
  windowUsages,
  type WindowUsage,
} from './fleet-view-model'

/** `2h47m` reads as one word on a phone; `2h 47m` does not. */
const spaced = (duration: string) => duration.replace(/([dh])(\d)/, '$1 $2')

export function AccountPlanRow({ account }: { account: FleetAccount }) {
  const plan = account.plan
  if (plan) {
    const price = formatPlanMonthlyPrice(plan)
    return (
      <div
        data-testid="account-plan"
        className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
      >
        <Link
          href={planCatalogHref(plan.key)}
          className="text-fg text-small font-medium underline-offset-4 hover:underline"
        >
          {plan.name}
        </Link>
        {price ? (
          <span
            data-testid="account-plan-price"
            className="text-fg-muted text-caption tabular-nums"
          >
            {price}
          </span>
        ) : null}
      </div>
    )
  }

  return (
    <div
      data-testid="account-plan"
      className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
    >
      <span className="text-fg-muted text-caption">
        {account.planLabel?.trim() || 'Plan unknown'}
      </span>
    </div>
  )
}

export function AccountMachineChips({
  account,
  machines,
}: {
  account: FleetAccount
  machines: FleetStatus['machines']
}) {
  return (
    <div
      data-testid="account-machines"
      className="flex flex-wrap items-center gap-1.5"
    >
      {account.machines.length === 0 ? (
        <span className="text-fg-muted text-caption">
          Not signed in on any machine
        </span>
      ) : (
        account.machines.map((machineId) => (
          <span
            key={machineId}
            data-testid="account-machine-chip"
            className="border-line bg-filled text-fg-muted rounded-control border px-1.5 py-0.5 text-xs leading-tight"
          >
            {machineLabel(machines, machineId)}
          </span>
        ))
      )}
    </div>
  )
}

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
      <li data-testid="usage-window" className="min-w-0 py-1">
        <p className="text-fg-muted text-caption tabular-nums">
          {[title, reset ? `resets in ${reset}` : 'no reading yet', problem]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {window.bucketNote ? (
          <p
            data-testid="window-bucket-note"
            title={window.bucketNote.full}
            className="text-fg-muted text-caption truncate"
          >
            {window.bucketNote.summary}
          </p>
        ) : null}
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
      {window.bucketNote ? (
        <p
          data-testid="window-bucket-note"
          title={window.bucketNote.full}
          className="text-fg-muted text-caption truncate"
        >
          {window.bucketNote.summary}
        </p>
      ) : null}
    </li>
  )
}

/** Who last read this account, on one line. */
function footerText(
  account: FleetAccount,
  machines: FleetStatus['machines'],
  now: number
): string {
  const label = (id: string) => machineLabel(machines, id)
  const { observedAt } = freshnessOf(account, now)
  const age = observedAt === null ? null : `${formatAge(now - observedAt)} ago`
  if (account.collector)
    return ['read by', label(account.collector.machineId), age]
      .filter(Boolean)
      .join(' ')
  if (account.kind === 'api')
    return age ? `reported by usage ${age}` : 'reported by usage'
  return age ? `read ${age}` : 'no machine is reading it'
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
  const provider = providerIdentity(account.providerKey)
  const name = account.displayName || account.label
  const secondaryLabel = name === account.label ? null : account.label
  const chip = accountStatusChip(account, now)
  const windows = windowUsages(account, now)
  const footer = footerText(account, machines, now)

  return (
    <Card size="sm" className="h-full py-3 data-[size=sm]:py-3">
      <CardContent>
        <article
          aria-label={`Account ${account.label}`}
          className="flex h-full min-w-0 flex-col gap-1.5"
        >
          <header className="flex min-w-0 items-center gap-2">
            <span className="flex shrink-0" title={provider.name}>
              <AiBrandIcon
                iconKey={provider.iconKey}
                name={provider.name}
                size={24}
              />
              <span className="sr-only">{provider.name}</span>
            </span>
            <h3 className="text-fg text-body min-w-0 truncate font-medium">
              {name}
            </h3>
            {secondaryLabel ? (
              <span className="text-fg-muted text-caption min-w-0 truncate">
                {secondaryLabel}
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
          <AccountPlanRow account={account} />
          <AccountMachineChips account={account} machines={machines} />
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

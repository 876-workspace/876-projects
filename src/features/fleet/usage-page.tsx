'use client'

import type { FleetAccount, FleetStatus } from '@876/projects/contracts'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import { FleetBadge, type FleetTone } from './fleet-badge'
import { FLEET_REFRESH_MS } from './fleet-data'
import { fetchFleet } from './fleet-page'
import { machineLabel } from './fleet-model'
import {
  collectorOf,
  formatAge,
  FRESHNESS_LABEL,
  freshnessOf,
  groupByProvider,
  sparklinePath,
  windowUsages,
  type Freshness,
  type WindowUsage,
} from './fleet-view-model'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'

const FRESHNESS_TONE: Record<Freshness, FleetTone> = {
  fresh: 'good',
  aging: 'warn',
  stale: 'bad',
  none: 'neutral',
}

function Sparkline({ values, label }: { values: number[]; label: string }) {
  const path = sparklinePath(values)
  if (!path)
    return (
      <span className="text-fg-muted text-xs" data-testid="no-history">
        No changes recorded
      </span>
    )
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      className="text-info h-6 w-24 shrink-0"
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function WindowRow({ window, now }: { window: WindowUsage; now: number }) {
  return (
    <li
      data-testid="usage-window"
      className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2"
    >
      <span className="text-fg min-w-0 flex-1 truncate text-sm">
        {window.name}
      </span>
      <Sparkline
        values={window.history}
        label={`${window.name} change history`}
      />
      <span className="text-fg w-20 text-right text-sm tabular-nums">
        {window.remainingPercent === null
          ? 'No percent'
          : `${window.remainingPercent}% left`}
      </span>
      <p className="text-fg-muted w-full text-xs">
        {window.resetText ? `Resets in ${window.resetText}` : 'No reset known'}
        {` · read ${formatAge(now - window.observedAt)} ago`}
      </p>
    </li>
  )
}

function AccountCard({
  account,
  machines,
  now,
}: {
  account: FleetAccount
  machines: FleetStatus['machines']
  now: number
}) {
  const { freshness, observedAt } = freshnessOf(account, now)
  const collector = collectorOf(account, (id) => machineLabel(machines, id))
  const windows = windowUsages(account, now)
  return (
    <Card>
      <CardContent>
        <article
          aria-label={`Account ${account.label}`}
          className="min-w-0 space-y-2"
        >
          <header className="flex min-w-0 flex-wrap items-center gap-2">
            <h3 className="text-fg min-w-0 truncate text-sm font-semibold">
              {account.label}
            </h3>
            <FleetBadge tone={FRESHNESS_TONE[freshness]}>
              {FRESHNESS_LABEL[freshness]}
              {observedAt !== null ? ` · ${formatAge(now - observedAt)}` : ''}
            </FleetBadge>
            {account.status === 'exhausted' ? (
              <FleetBadge tone="bad">Out of quota</FleetBadge>
            ) : null}
          </header>
          <p className="text-fg-muted text-xs" data-testid="instances">
            {account.machines.length === 0
              ? 'No machine has this account'
              : `On ${account.machines.map((id) => machineLabel(machines, id)).join(', ')}`}
          </p>
          <p
            className="flex items-center gap-2 text-xs"
            data-testid="collector"
          >
            <FleetBadge tone={collector.tone} dot>
              Collector
            </FleetBadge>
            <span className="text-fg-muted">{collector.label}</span>
          </p>
          {windows.length === 0 ? (
            <p className="text-fg-muted text-xs">
              No usage windows reported for this account.
            </p>
          ) : (
            <ul className="divide-line divide-y">
              {windows.map((window) => (
                <WindowRow key={window.key} window={window} now={now} />
              ))}
            </ul>
          )}
        </article>
      </CardContent>
    </Card>
  )
}

const refreshInterval = () => FLEET_REFRESH_MS

/** The accounts by provider, each once with its machines, windows, freshness and collector. */
export function UsagePage({
  initialFleet,
  initialError = false,
  generatedAt,
}: {
  initialFleet: FleetStatus
  initialError?: boolean
  generatedAt: number
}) {
  const live = useLiveSnapshot(
    initialFleet,
    generatedAt,
    initialError ? 'error' : 'ok',
    true,
    fetchFleet,
    refreshInterval
  )
  const groups = groupByProvider(live.data.accounts)
  return (
    <div className="@container space-y-6">
      {live.failed || live.authRequired ? (
        <Callout
          tone="negative"
          role="alert"
          label="Usage could not be refreshed"
        >
          Showing the last available readings.
        </Callout>
      ) : null}
      {groups.length === 0 ? (
        <Card>
          <CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No accounts reporting.</EmptyTitle>
                <EmptyDescription>
                  Accounts appear here once a machine reads their usage.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        groups.map((group) => (
          <section
            key={group.provider}
            aria-label={`Provider ${group.provider}`}
            className="space-y-3"
          >
            <h2 className="text-fg text-base font-semibold">
              {group.provider}
            </h2>
            <ul className="grid gap-3 @min-[40rem]:grid-cols-2">
              {group.accounts.map((account) => (
                <li key={account.accountRef} className="min-w-0">
                  <AccountCard
                    account={account}
                    machines={live.data.machines}
                    now={live.now}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}

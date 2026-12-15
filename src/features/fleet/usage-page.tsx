'use client'

import { useMemo, useState } from 'react'
import {
  usedTone,
  type FleetAccount,
  type FleetStatus,
} from '@876/projects/contracts'
import { AiBrandIcon } from '@/ai/branding/react/ai-brand-icon'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import { Card, CardContent } from '@/design-system/data/card'
import { Callout } from '@/design-system/data/callout'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { SegmentedControl } from '@/design-system/data/segmented-control'
import { UsedMeter } from '@/features/usage/used-meter'
import { AccountCard } from './account-card'
import { FleetBadge } from './fleet-badge'
import { FLEET_REFRESH_MS } from './fleet-data'
import { fetchFleet } from './fleet-page'
import {
  groupByProvider,
  providerIdentity,
  type ProviderGroup,
} from './fleet-view-model'
import {
  accountSummary,
  harnessName,
  readyNowLine,
  readyNowOf,
  type AccountSummary,
} from './usage-model'
import { useViewerTimeZone } from './use-viewer-time-zone'

const refreshInterval = () => FLEET_REFRESH_MS

type Row = { account: FleetAccount; summary: AccountSummary }

function ReadyNow({
  fleet,
  now,
  timeZone,
}: {
  fleet: FleetStatus
  now: number
  timeZone?: string
}) {
  const groups = readyNowOf(fleet, now)
  if (groups.length === 0) return null
  return (
    <section aria-labelledby="usage-ready-now" className="space-y-2">
      <h2 id="usage-ready-now" className="text-fg text-heading font-medium">
        Ready now
      </h2>
      <ul className="divide-divider border-line rounded-card divide-y border">
        {groups.map((group) => {
          const line = readyNowLine(group, now, timeZone)
          return (
            <li
              key={group.harnessKey}
              data-testid="ready-now-line"
              className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2"
            >
              <span className="text-fg text-small w-20 shrink-0 font-medium">
                {harnessName(group.harnessKey)}
              </span>
              <span
                className={
                  line.ready ? 'text-fg text-small' : 'text-fg-muted text-small'
                }
              >
                {line.text}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function NeedsYou({ rows }: { rows: Row[] }) {
  const needing = rows.filter((row) => row.summary.action !== null)
  if (needing.length === 0) return null
  return (
    <section aria-labelledby="usage-needs-you" className="space-y-2">
      <h2 id="usage-needs-you" className="text-fg text-heading font-medium">
        Needs you
      </h2>
      <ul className="divide-divider border-line rounded-card divide-y border">
        {needing.map(({ account, summary }) => (
          <li
            key={account.accountRef}
            data-testid="needs-you-item"
            className="flex min-w-0 flex-col gap-0.5 px-3 py-2"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="text-fg text-small truncate font-medium">
                {account.displayName || account.label}
              </span>
              <FleetBadge tone={summary.tone}>{summary.label}</FleetBadge>
              {summary.note ? (
                <span className="text-fg-muted text-caption truncate">
                  {summary.note}
                </span>
              ) : null}
            </div>
            <p className="text-fg-muted text-caption">{summary.action}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

function AccountRow({
  row,
  machines,
  now,
  timeZone,
}: {
  row: Row
  machines: FleetStatus['machines']
  now: number
  timeZone?: string
}) {
  const { account, summary } = row
  const provider = providerIdentity(account.providerKey)
  const name = account.displayName || account.label
  return (
    <li className="min-w-0">
      <details data-testid="account-row" className="group">
        <summary className="flex min-w-0 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
          <span className="flex shrink-0" title={provider.name}>
            <AiBrandIcon
              iconKey={provider.iconKey}
              name={provider.name}
              size={20}
            />
          </span>
          <span className="text-fg text-body min-w-0 flex-1 truncate font-medium">
            {name}
            {name !== account.label ? (
              <span className="text-fg-muted text-caption ml-2 font-normal">
                {account.label}
              </span>
            ) : null}
          </span>
          <FleetBadge tone={summary.tone} data-testid="status-chip">
            {summary.label}
          </FleetBadge>
          {summary.note ? (
            <span className="text-fg-muted text-caption tabular-nums">
              {summary.note}
            </span>
          ) : null}
          {summary.usedPercent !== null ? (
            <span className="flex w-full items-center gap-2 @min-[40rem]:w-40">
              <UsedMeter
                usedPercent={summary.usedPercent}
                tone={
                  summary.state === 'limit-reached'
                    ? 'negative'
                    : usedTone(summary.usedPercent)
                }
                label={`${name}: ${summary.usedPercent}% used`}
              />
              <span className="text-fg text-caption w-16 shrink-0 text-right tabular-nums">
                {summary.usedPercent}% used
              </span>
            </span>
          ) : null}
        </summary>
        <div className="px-3 pb-3">
          <AccountCard
            account={account}
            machines={machines}
            now={now}
            timeZone={timeZone}
          />
        </div>
      </details>
    </li>
  )
}

function ProviderSection({
  group,
  rows,
  machines,
  now,
  timeZone,
}: {
  group: ProviderGroup
  rows: Row[]
  machines: FleetStatus['machines']
  now: number
  timeZone?: string
}) {
  const provider = providerIdentity(group.provider)
  const active = rows.filter((row) => row.account.status !== 'disabled')
  const paused = rows.filter((row) => row.account.status === 'disabled')
  return (
    <section aria-label={`Provider ${provider.name}`} className="space-y-2">
      <h2 className="text-fg text-heading flex items-center gap-2 font-medium">
        {provider.name}
        <span className="text-fg-muted text-small font-normal">
          {group.accounts.length}
        </span>
      </h2>
      {active.length > 0 ? (
        <Card size="sm" className="py-0 data-[size=sm]:py-0">
          <CardContent className="px-0">
            <ul className="divide-divider divide-y">
              {active.map((row) => (
                <AccountRow
                  key={row.account.accountRef}
                  row={row}
                  machines={machines}
                  now={now}
                  timeZone={timeZone}
                />
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      {paused.length > 0 ? (
        <details data-testid="paused-accounts" className="space-y-2">
          <summary className="text-fg-muted text-small cursor-pointer py-1">
            Paused accounts ({paused.length})
          </summary>
          <ul className="divide-divider border-line rounded-card divide-y border">
            {paused.map((row) => (
              <AccountRow
                key={row.account.accountRef}
                row={row}
                machines={machines}
                now={now}
                timeZone={timeZone}
              />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  )
}

/**
 * Usage: where work can run now, what needs you, then every account once
 * under its provider as a short row that opens to its limits.
 */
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
  const timeZone = useViewerTimeZone()
  const [providerFilter, setProviderFilter] = useState<string>('all')

  const groups = useMemo(
    () => groupByProvider(live.data.accounts),
    [live.data.accounts]
  )
  const rowsByRef = useMemo(() => {
    const map = new Map<string, Row>()
    for (const account of live.data.accounts)
      map.set(account.accountRef, {
        account,
        summary: accountSummary(
          account,
          live.data.suspendedRoutes,
          live.now,
          timeZone
        ),
      })
    return map
  }, [live.data.accounts, live.data.suspendedRoutes, live.now, timeZone])
  const visibleGroups =
    providerFilter === 'all'
      ? groups
      : groups.filter((group) => group.provider === providerFilter)
  const rowsOf = (group: ProviderGroup) =>
    group.accounts.flatMap((account) => rowsByRef.get(account.accountRef) ?? [])

  return (
    <div className="@container space-y-6 pb-20 md:pb-0">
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
        <>
          <ReadyNow fleet={live.data} now={live.now} timeZone={timeZone} />
          <NeedsYou rows={[...rowsByRef.values()]} />

          {groups.length > 1 ? (
            <SegmentedControl
              ariaLabel="Provider"
              options={[
                { value: 'all', label: 'All' },
                ...groups.map((group) => ({
                  value: group.provider,
                  label: `${providerIdentity(group.provider).name} ${group.accounts.length}`,
                })),
              ]}
              value={providerFilter}
              onValueChange={setProviderFilter}
            />
          ) : null}

          {visibleGroups.map((group) => (
            <ProviderSection
              key={group.provider}
              group={group}
              rows={rowsOf(group)}
              machines={live.data.machines}
              now={live.now}
              timeZone={timeZone}
            />
          ))}
        </>
      )}
    </div>
  )
}

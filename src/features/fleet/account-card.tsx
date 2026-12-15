import Link from 'next/link'
import type { FleetAccount, FleetStatus } from '@876/projects/contracts'
import { AccountKeepAliveSettings } from './account-keepalive-settings'
import { FleetBadge } from './fleet-badge'
import { machineLabel } from './fleet-model'
import { formatAgo } from '@876/projects/contracts'
import {
  accountHarnessKey,
  formatPlanMonthlyPrice,
  freshnessOf,
  planCatalogHref,
  sparklinePath,
} from './fleet-view-model'
import { accountLimits, type LimitRow } from './usage-model'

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
      className="text-data h-4 w-16 shrink-0"
    >
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

/** A thin meter of the share used; colour only says how close it is to full. */
export function UsedMeter({
  usedPercent,
  tone,
  label,
}: {
  usedPercent: number
  tone: 'neutral' | 'warning' | 'negative'
  label: string
}) {
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={usedPercent}
      data-tone={tone}
      className="ds-meter h-1.5 min-w-0 flex-1"
    >
      <div
        className="h-full rounded-(--console-radius-pill) bg-(--tone)"
        style={{ width: `${Math.min(100, usedPercent)}%` }}
      />
    </div>
  )
}

function LimitItem({ row }: { row: LimitRow }) {
  return (
    <li data-testid="usage-limit" className="min-w-0 py-1.5">
      <div className="flex min-w-0 items-center gap-3">
        <span
          className="text-fg text-small w-24 shrink-0 truncate"
          title={row.title}
        >
          {row.title}
        </span>
        {row.usedPercent !== null ? (
          <UsedMeter
            usedPercent={row.usedPercent}
            tone={row.meterTone}
            label={`${row.title}: ${row.usedPercent}% used`}
          />
        ) : (
          <span className="text-fg-muted text-caption min-w-0 flex-1">
            No percentage reported
          </span>
        )}
        <span className="text-fg text-small w-20 shrink-0 text-right font-medium tabular-nums">
          {row.usedPercent !== null ? `${row.usedPercent}% used` : null}
        </span>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5">
        {row.status !== 'ok' ? (
          <FleetBadge tone={row.tone} data-testid="limit-status">
            {row.statusLabel}
          </FleetBadge>
        ) : null}
        {row.detail ? (
          <span className="text-fg-muted text-caption tabular-nums">
            {row.detail}
          </span>
        ) : null}
        <span className="text-fg-muted text-caption" data-testid="limit-source">
          {row.source}
        </span>
      </div>
    </li>
  )
}

/** Who reads this account and when it was last read, on one line. */
function readerText(
  account: FleetAccount,
  machines: FleetStatus['machines'],
  now: number
): string {
  const { observedAt } = freshnessOf(account, now)
  const age = observedAt === null ? null : formatAgo(observedAt, now)
  if (account.collector && account.collector.expiresAt > now) {
    const machine = machines.find(({ id }) => id === account.collector?.machineId)
    const label = machineLabel(machines, account.collector.machineId)
    return [
      machine?.online ? `Read by ${label}` : `Reader lease on ${label} (${machine ? 'offline' : 'status unknown'})`,
      age ? `last reading ${age}` : null,
    ]
      .filter(Boolean)
      .join(' · ')
  }
  if (account.kind === 'api')
    return age ? `Reported from usage, ${age}` : 'Reported from usage'
  return age
    ? `No machine is reading it now · last reading ${age}`
    : 'No machine is reading it'
}

/**
 * What an account row opens to: every limit as % used with its one status and
 * when it resets, each model's own limits under them, and the rest (machines,
 * reader, plan, keep-alive, history) behind Details.
 */
export function AccountCard({
  account,
  machines,
  now,
  timeZone,
}: {
  account: FleetAccount
  machines: FleetStatus['machines']
  now: number
  timeZone?: string
}) {
  const name = account.displayName || account.label
  const limits = accountLimits(account, now, timeZone)
  const notes = [...limits.account, ...limits.models].filter(
    (row) => row.bucketNote
  )
  const histories = [...limits.account, ...limits.models].filter(
    (row) => row.history.length >= 2
  )

  return (
    <article
      aria-label={`Account ${account.label}`}
      className="flex min-w-0 flex-col gap-2"
    >
      {limits.account.length === 0 && limits.models.length === 0 ? (
        <p className="text-fg-muted text-caption">No reading yet</p>
      ) : null}
      {limits.account.length > 0 ? (
        <ul className="divide-divider divide-y">
          {limits.account.map((row) => (
            <LimitItem key={row.key} row={row} />
          ))}
        </ul>
      ) : null}
      {limits.models.length > 0 ? (
        <section aria-label="Model limits" className="space-y-1">
          <h4 className="text-fg-muted text-caption font-medium">
            Model limits
          </h4>
          <ul className="divide-divider border-line divide-y border-l pl-3">
            {limits.models.map((row) => (
              <LimitItem key={row.key} row={row} />
            ))}
          </ul>
        </section>
      ) : null}
      <details data-testid="account-details" className="group">
        <summary className="text-fg-muted text-small cursor-pointer py-1">
          Details
        </summary>
        <div className="flex min-w-0 flex-col gap-2 pt-1">
          <AccountPlanRow account={account} />
          <AccountMachineChips account={account} machines={machines} />
          <p
            className="text-fg-muted text-caption"
            data-testid="account-footer"
          >
            {readerText(account, machines, now)}
          </p>
          {notes.map((row) => (
            <p
              key={row.key}
              data-testid="window-bucket-note"
              title={row.bucketNote!.full}
              className="text-fg-muted text-caption"
            >
              {row.title}: {row.bucketNote!.summary}
            </p>
          ))}
          {histories.length > 0 ? (
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {histories.map((row) => (
                <li
                  key={row.key}
                  className="text-fg-muted text-caption flex items-center gap-2"
                >
                  <span>{row.title} history</span>
                  <Sparkline
                    values={row.history}
                    label={`${row.title} change history`}
                  />
                </li>
              ))}
            </ul>
          ) : null}
          <AccountKeepAliveSettings
            accountRef={account.accountRef}
            accountName={name}
            harness={accountHarnessKey(account)}
          />
        </div>
      </details>
    </article>
  )
}

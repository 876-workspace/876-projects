'use client'

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import {
  formatAgo,
  formatWhen,
  type FleetUsageAccount,
  type FleetUsageLimit,
} from '@876/projects/contracts'
import { AiBrandIcon, HarnessMark } from '@/ai/branding/react/ai-brand-icon'
import { providerIdentity } from '@/features/fleet/fleet-view-model'
import { InfoIcon, RefreshCw } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import type { UsageSummaryResponse } from '@/types/usage'
import { GatewayUsageCard } from './gateway-usage-card'
import { UsageRingGraphic } from './usage-ring'
import { UsedMeter } from './used-meter'

const ALL = 'all'

function limitDetail(
  limit: FleetUsageLimit,
  now: number,
  timeZone: string | undefined
): string {
  const parts: string[] = []
  if (limit.status === 'stale') parts.push('Old reading')
  if (limit.status === 'unreadable') parts.push('Last read failed')
  if (limit.resetsAt !== null && limit.resetsAt > now)
    parts.push(
      limit.usedPercent === 100
        ? `Opens ${formatWhen(limit.resetsAt, now, timeZone)}`
        : `Resets ${formatWhen(limit.resetsAt, now, timeZone)}`
    )
  if (limit.runsOutAt !== null)
    parts.push(`runs out ${formatWhen(limit.runsOutAt, now, timeZone)}`)
  const text = parts.join(' · ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function LimitRow({
  limit,
  now,
  timeZone,
  indent,
}: {
  limit: FleetUsageLimit
  now: number
  timeZone: string | undefined
  indent: boolean
}) {
  const detail = limitDetail(limit, now, timeZone)
  return (
    <li
      data-testid="usage-sheet-limit"
      className={cn('min-w-0 py-1.5', indent && 'pl-4')}
    >
      <div className="flex min-w-0 items-center justify-between gap-3">
        <span className="text-fg text-small min-w-0 truncate">
          {limit.title}
        </span>
        <span className="text-fg text-small shrink-0 font-medium tabular-nums">
          {limit.usedPercent === null
            ? 'No percentage'
            : limit.usedPercent === 100
              ? 'Limit reached'
              : `${limit.usedPercent}% used`}
        </span>
      </div>
      {limit.usedPercent !== null ? (
        <div className="flex pt-1">
          <UsedMeter
            usedPercent={limit.usedPercent}
            tone={limit.tone}
            label={`${limit.title}: ${limit.usedPercent}% used`}
          />
        </div>
      ) : null}
      {detail ? (
        <p className="text-fg-muted text-caption pt-1 tabular-nums">{detail}</p>
      ) : null}
    </li>
  )
}

function AccountBlock({
  account,
  now,
  timeZone,
}: {
  account: FleetUsageAccount
  now: number
  timeZone: string | undefined
}) {
  const provider = providerIdentity(account.providerKey)
  const wide = account.limits.filter((limit) => limit.scopeModel === null)
  const models = account.limits.filter((limit) => limit.scopeModel !== null)
  return (
    <section
      data-testid="usage-sheet-account"
      aria-label={account.name}
      className="bg-raised rounded-panel flex min-w-0 flex-col gap-1 p-3"
    >
      <header className="flex min-w-0 items-center gap-2">
        {account.harnessKey ? (
          <HarnessMark harness={account.harnessKey} />
        ) : (
          <AiBrandIcon
            iconKey={provider.iconKey}
            name={provider.name}
            size={16}
          />
        )}
        <span className="text-fg text-small min-w-0 truncate font-medium">
          {account.productName} · {account.name}
        </span>
        {account.planName ? (
          <span className="text-fg-muted text-caption shrink-0 truncate">
            {account.planName}
          </span>
        ) : null}
      </header>
      {account.gateway ? (
        <GatewayUsageCard card={account.gateway} now={now} timeZone={timeZone} />
      ) : (
        <ul className="flex flex-col">
          {wide.map((limit) => (
            <LimitRow
              key={limit.key}
              limit={limit}
              now={now}
              timeZone={timeZone}
              indent={false}
            />
          ))}
          {models.map((limit) => (
            <LimitRow
              key={limit.key}
              limit={limit}
              now={now}
              timeZone={timeZone}
              indent
            />
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * The sheet's content: headline, provider chips, one block per account,
 * unreadable accounts as single lines, and when the newest reading was taken.
 * Shared by the phone sheet, the desktop popover and the Home widget.
 */
export function UsageSheetBody({
  summary,
  now,
  timeZone,
  onRefresh,
  refreshing = false,
  refreshFailed = false,
  showHeader = true,
  inset = false,
}: {
  summary: UsageSummaryResponse
  now: number
  timeZone?: string
  onRefresh?: () => void
  refreshing?: boolean
  /** The latest request failed, so the summary is an earlier one. */
  refreshFailed?: boolean
  showHeader?: boolean
  /** Leave room at the start of the header for the phone sheet's close button. */
  inset?: boolean
}) {
  const [provider, setProvider] = useState<string>(ALL)
  const [infoOpen, setInfoOpen] = useState(false)
  const readable = summary.accounts.filter(
    (entry) => entry.unavailable === null
  )
  const unavailable = summary.accounts.filter(
    (entry) => entry.unavailable !== null
  )
  const shown =
    provider === ALL
      ? readable
      : readable.filter((entry) => entry.providerKey === provider)
  const shownUnavailable =
    provider === ALL
      ? unavailable
      : unavailable.filter((entry) => entry.providerKey === provider)
  return (
    <div data-testid="usage-sheet-body" className="flex min-w-0 flex-col gap-3">
      {showHeader ? (
        <div
          className={cn(
            'flex items-center justify-between gap-2',
            inset && 'pl-12'
          )}
        >
          <h2 className="text-heading text-fg">Usage</h2>
          <div className="flex items-center gap-1">
            {onRefresh ? (
              <button
                type="button"
                aria-label="Refresh usage"
                disabled={refreshing}
                onClick={onRefresh}
                className="text-fg-muted hover:text-fg focus-visible:outline-info flex size-9 items-center justify-center rounded-full outline-none focus-visible:outline-2 disabled:opacity-50 [&_svg]:size-4"
              >
                <RefreshCw
                  aria-hidden
                  className={
                    refreshing
                      ? 'animate-spin motion-reduce:animate-none'
                      : undefined
                  }
                />
              </button>
            ) : null}
            <button
              type="button"
              aria-label="About usage readings"
              aria-expanded={infoOpen}
              onClick={() => setInfoOpen((open) => !open)}
              className="text-fg-muted hover:text-fg focus-visible:outline-info flex size-9 items-center justify-center rounded-full outline-none focus-visible:outline-2 [&_svg]:size-4"
            >
              <InfoIcon aria-hidden />
            </button>
          </div>
        </div>
      ) : null}
      {infoOpen ? (
        <p
          data-testid="usage-sheet-info"
          className="text-fg-muted text-caption bg-raised rounded-panel p-3"
        >
          Readings come from the machines that use each account, about every
          five minutes. Percentages are what the provider reports.
        </p>
      ) : null}
      <p
        data-testid="usage-sheet-headline"
        className="text-fg text-body bg-raised rounded-panel p-3"
      >
        {summary.headline}
      </p>
      {summary.providers.length > 1 ? (
        <div
          role="group"
          aria-label="Providers"
          className="flex flex-wrap gap-2"
        >
          <ProviderChip
            label="All"
            selected={provider === ALL}
            onSelect={() => setProvider(ALL)}
          />
          {summary.providers.map((entry) => {
            const identity = providerIdentity(entry.providerKey)
            return (
              <ProviderChip
                key={entry.providerKey}
                label={identity.name}
                selected={provider === entry.providerKey}
                onSelect={() => setProvider(entry.providerKey)}
                ring={
                  <UsageRingGraphic
                    percent={entry.worstPercent}
                    tone={entry.tone}
                    size={16}
                    stroke={2}
                    showNumber={false}
                  />
                }
              />
            )
          })}
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        {shown.map((account) => (
          <AccountBlock
            key={account.accountRef}
            account={account}
            now={now}
            timeZone={timeZone}
          />
        ))}
      </div>
      {shownUnavailable.length > 0 ? (
        <ul className="text-fg-muted text-caption flex flex-col gap-1">
          {shownUnavailable.map((account) => (
            <li key={account.accountRef} data-testid="usage-sheet-unavailable">
              {account.name} · {account.unavailable?.reason}
            </li>
          ))}
        </ul>
      ) : null}
      <footer className="text-fg-muted text-caption flex items-center justify-between gap-2">
        <span>
          {summary.newestReadingAt !== null
            ? `Read ${formatAgo(summary.newestReadingAt, now)}`
            : 'No readings yet'}
          {refreshFailed ? ' · Could not refresh' : null}
        </span>
        {summary.allUsage === false ? null : (
          <Link href="/fleet/usage" className="text-fg hover:underline">
            All usage
          </Link>
        )}
      </footer>
    </div>
  )
}

function ProviderChip({
  label,
  selected,
  onSelect,
  ring,
}: {
  label: string
  selected: boolean
  onSelect: () => void
  ring?: ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'text-small focus-visible:outline-info inline-flex h-8 items-center gap-1.5 rounded-full px-3 outline-none focus-visible:outline-2',
        selected ? 'bg-filled text-fg' : 'bg-raised text-fg-muted hover:text-fg'
      )}
    >
      {ring}
      {label}
    </button>
  )
}

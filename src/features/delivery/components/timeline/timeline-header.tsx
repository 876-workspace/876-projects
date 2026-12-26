import Link from 'next/link'
import type { ReactNode } from 'react'
import {
  ChevronRight,
  Clock,
  Hash,
  Sparkles,
  Users,
} from '@/components/ui/icons'
import { PageHeader, PageTitle } from '@/design-system/layout/page'
import { PageChrome } from '@/design-system/adaptive/shell/page-chrome'
import { Badge } from '@/design-system/primitives/badge'
import { cn } from '@/lib/utils'
import {
  API_PRICE_LABEL,
  formatApiValue,
  NO_AMOUNTS,
  paidAmount,
  type UsageAmounts,
} from '../../../usage/usage-amounts.js'
import {
  formatCompactNumber,
  formatTimelineDuration,
  formatTimestampUtc,
  statusBadgeTone,
} from './timeline-model.js'

export type BreadcrumbCrumb = {
  label: string
  href?: string
}

export type TimelineHeaderProps = {
  /** Breadcrumb trail starting with Runs. */
  breadcrumbs: readonly BreadcrumbCrumb[]
  title: string
  status: string
  /** Optional extra badges beside the primary status pill (e.g., strategy or Accepted). */
  extraBadges?: ReactNode
  /** Right-aligned existing actions for this record. */
  actions?: ReactNode
  /** Record ID (Run id or Execution id). */
  recordId: string
  /** Trigger, Issue ref, strategy, or Brief context shown on the meta line. */
  trigger?: ReactNode
  startedAt: number | null
  durationSeconds?: number | null
  agentCount?: number | null
  totalTokens?: number | null
  amounts?: UsageAmounts
  className?: string
}

type TimelineFacts = Pick<
  TimelineHeaderProps,
  | 'recordId'
  | 'trigger'
  | 'startedAt'
  | 'durationSeconds'
  | 'agentCount'
  | 'totalTokens'
  | 'amounts'
>

/** A record's ID, trigger, start, agents and spend, one element for each. */
export function timelineFacts({
  recordId,
  trigger,
  startedAt,
  durationSeconds = null,
  agentCount = null,
  totalTokens = null,
  amounts = NO_AMOUNTS,
}: TimelineFacts): ReactNode[] {
  const value = formatApiValue(amounts)
  const paid = paidAmount(amounts)
  return [
    <span key="id" className="inline-flex items-center gap-1 font-mono text-xs">
      <Hash aria-hidden="true" className="text-fg-faint size-3.5" />
      <span>{recordId}</span>
    </span>,
    trigger ? (
      <span key="trigger" className="inline-flex min-w-0 items-center gap-1.5">
        {trigger}
      </span>
    ) : null,
    startedAt !== null ? (
      <span key="started" className="inline-flex items-center gap-1.5">
        <Clock aria-hidden="true" className="text-fg-faint size-3.5" />
        <time dateTime={new Date(startedAt * 1000).toISOString()}>
          {formatTimestampUtc(startedAt)}
        </time>
        {durationSeconds !== null ? (
          <span className="text-fg-faint">
            ({formatTimelineDuration(durationSeconds)})
          </span>
        ) : null}
      </span>
    ) : null,
    agentCount !== null && agentCount > 0 ? (
      <span key="agents" className="inline-flex items-center gap-1.5">
        <Users aria-hidden="true" className="text-fg-faint size-3.5" />
        <span>
          {agentCount} {agentCount === 1 ? 'agent' : 'agents'}
        </span>
      </span>
    ) : null,
    totalTokens !== null ? (
      <span key="tokens" className="inline-flex items-center gap-1.5">
        <Sparkles aria-hidden="true" className="text-fg-faint size-3.5" />
        <span>{formatCompactNumber(totalTokens)} tokens</span>
      </span>
    ) : null,
    value ? (
      <span key="value">
        {value} {API_PRICE_LABEL}
      </span>
    ) : null,
    paid ? (
      <span key="paid">
        {paid.amount} {paid.label.toLowerCase()}
      </span>
    ) : null,
  ]
}

/**
 * Title row and metadata strip shared by Run detail and Execution detail
 * (reference frame f01.png on Console PageHeader / PageTitle / Badge tokens).
 * It declares the phone's `record` top bar; the page's `PageBack` gives back.
 */
export function TimelineHeader({
  breadcrumbs,
  title,
  status,
  extraBadges,
  actions,
  recordId,
  trigger,
  startedAt,
  durationSeconds = null,
  agentCount = null,
  totalTokens = null,
  amounts = NO_AMOUNTS,
  className,
}: TimelineHeaderProps) {
  const formattedStatus = status.replaceAll('-', ' ').replaceAll('_', ' ')

  return (
    <div className={cn('flex min-w-0 flex-col gap-3', className)}>
      <PageChrome config="record" title={title} />
      <PageHeader actions={actions}>
        <nav
          aria-label="Breadcrumb"
          className="text-small text-fg-muted flex flex-wrap items-center gap-1"
        >
          {breadcrumbs.map((crumb, index) => (
            <span
              key={`${crumb.label}-${index}`}
              className="inline-flex items-center gap-1"
            >
              {index > 0 ? (
                <ChevronRight
                  aria-hidden="true"
                  className="text-fg-faint size-3.5 shrink-0"
                />
              ) : null}
              {crumb.href ? (
                <Link
                  href={crumb.href}
                  className="hover:text-fg rounded-sm underline-offset-4 transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-(--console-focus) focus-visible:outline-none"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span className="text-fg-muted">{crumb.label}</span>
              )}
            </span>
          ))}
        </nav>

        <PageTitle
          status={
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="pill" tone={statusBadgeTone(status)}>
                <span className="capitalize">{formattedStatus}</span>
              </Badge>
              {extraBadges}
            </div>
          }
        >
          {title}
        </PageTitle>

        <div
          data-slot="timeline-meta-line"
          className="text-small text-fg-muted flex flex-wrap items-center gap-x-4 gap-y-1.5 tabular-nums"
        >
          {timelineFacts({
            recordId,
            trigger,
            startedAt,
            durationSeconds,
            agentCount,
            totalTokens,
            amounts,
          })}
        </div>
      </PageHeader>
    </div>
  )
}

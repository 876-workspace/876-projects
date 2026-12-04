import * as React from 'react'
import Link from 'next/link'

import type { MetricResult } from '@876/projects/metrics'
import { cn } from '@/lib/utils'
import {
  type ChartResultProps,
  defaultEmptyMessage,
  formatMetricValue,
  groupCurrency,
  okResult,
  selectGroup,
  shareBasisPoints,
} from '@/components/ui/dashboard/charts/model'

import { DashboardTileEmpty, DashboardTileUnavailable } from '../dashboard-tile'

export type SegmentedBarProps = ChartResultProps & {
  /** `receivables-overdue` for the same as-of moment; shown beside the "Overdue" heading. */
  overdue?: MetricResult
  /** Link for one bucket's legend column. */
  bucketHref?: (bucketKey: string) => string
}

/** Ordered parts of one total: current solid, overdue hatched (warn), the oldest hatched (bad). */
export function SegmentedBar({
  result,
  overdue,
  label,
  currency,
  emptyMessage,
  className,
  bucketHref,
}: SegmentedBarProps) {
  const ok = okResult(result)
  if (!ok) return <DashboardTileUnavailable />
  const group = selectGroup(ok, currency)
  const parts = group?.breakdown ?? []
  if (!group || parts.length === 0 || BigInt(group.value) <= 0n)
    return (
      <DashboardTileEmpty
        message={emptyMessage ?? defaultEmptyMessage(currency)}
      />
    )

  const code = groupCurrency(ok, group)
  const money = (value: string) => formatMetricValue(value, ok.unit, code)
  const overdueParts = parts.filter((part) => part.key !== 'current')
  const current = parts.filter((part) => part.key === 'current')
  const overdueOk = overdue ? okResult(overdue) : null
  const overdueGroup = overdueOk ? selectGroup(overdueOk, currency) : null

  // Current is blue; overdue runs amber into pink: the last two overdue
  // buckets are pink, the second of them softer. Solid, not hatched: none of
  // these is an estimate.
  const ageStyle = (key: string) => {
    if (key === 'current') return { tone: 'info', soft: false } as const
    const index = overdueParts.findIndex((part) => part.key === key)
    const last = overdueParts.length - 1
    if (index === last) return { tone: 'negative', soft: false } as const
    if (index === last - 1 && last >= 2)
      return { tone: 'negative', soft: true } as const

    return { tone: 'warning', soft: false } as const
  }

  const column = (part: (typeof parts)[number]) => {
    const body = (
      <>
        <span className="text-small text-fg-muted flex items-center gap-1.5">
          <span
            aria-hidden="true"
            data-tone={ageStyle(part.key).tone}
            className={cn(
              'size-2 shrink-0 rounded-full bg-(--tone)',
              ageStyle(part.key).soft && 'opacity-60'
            )}
          />
          {part.label}
        </span>
        <span className="text-heading text-fg tabular-nums">
          {money(part.value)}
        </span>
      </>
    )
    const classes = 'flex min-w-0 flex-col gap-0.5'

    return bucketHref ? (
      <Link
        key={part.key}
        href={bucketHref(part.key)}
        className={cn(classes, 'hover:underline')}
      >
        {body}
      </Link>
    ) : (
      <div key={part.key} className={classes}>
        {body}
      </div>
    )
  }

  return (
    <div
      role="group"
      aria-label={`${label}: ${money(group.value)} unpaid`}
      className={cn('flex h-full min-h-0 flex-col gap-3', className)}
    >
      <p className="text-small text-fg-muted">
        Total unpaid{' '}
        <span className="text-fg font-medium tabular-nums">
          {money(group.value)}
        </span>
      </p>
      <div aria-hidden="true" className="flex h-3 gap-0.5">
        {parts.map((part) => {
          if (BigInt(part.value) <= 0n) return null
          const age = ageStyle(part.key)

          return (
            <div
              key={part.key}
              data-bucket={part.key}
              data-tone={age.tone}
              className={cn(
                'rounded-pill min-w-0.5 bg-(--tone)',
                age.soft && 'opacity-60'
              )}
              style={{
                flex: `${shareBasisPoints(part.value, group.value)} 1 0`,
                minWidth: 2,
              }}
            />
          )
        })}
      </div>
      <div className="mt-auto flex flex-wrap gap-x-6 gap-y-3">
        {current.map(column)}
        {overdueParts.length > 0 && (
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-small text-bad font-medium">
              Overdue
              {overdueGroup && (
                <span className="tabular-nums">
                  {' '}
                  {formatMetricValue(
                    overdueGroup.value,
                    overdueOk!.unit,
                    groupCurrency(overdueOk!, overdueGroup)
                  )}
                </span>
              )}
            </span>
            <div className="border-bad flex flex-wrap gap-x-5 gap-y-2 border-t pt-1.5">
              {overdueParts.map(column)}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

import * as React from 'react'
import Link from 'next/link'

import { cn } from '@/lib/utils'
import {
  type ChartResultProps,
  type ChartSize,
  defaultEmptyMessage,
  formatMetricValue,
  groupCurrency,
  okResult,
  selectGroup,
  shareBasisPoints,
} from '@/components/ui/dashboard/charts/model'

import { DashboardTileEmpty, DashboardTileUnavailable } from '../dashboard-tile'

export type RankedListProps = ChartResultProps & {
  size: ChartSize
  /** Rows shown; defaults to five at card size and eight at half and wider. */
  limit?: number
  /** Where "N more" goes, normally the page behind the tile. */
  moreHref?: string
  /** Link for one row. */
  rowHref?: (rowKey: string) => string
}

/** FactRow geometry (hairline dividers; 44 px rows so five fit a card) with a `.ds-meter` share bar under each. */
export function RankedList({
  result,
  label,
  currency,
  emptyMessage,
  className,
  size,
  limit,
  moreHref,
  rowHref,
}: RankedListProps) {
  const ok = okResult(result)
  if (!ok) return <DashboardTileUnavailable />
  const group = selectGroup(ok, currency)
  const rows = group?.breakdown ?? []
  if (!group || rows.length === 0)
    return (
      <DashboardTileEmpty
        message={emptyMessage ?? defaultEmptyMessage(currency)}
      />
    )

  const code = groupCurrency(ok, group)
  const max = limit ?? (size === 'card' || size === 'kpi' ? 5 : 8)
  const shown = rows.slice(0, max)
  const hidden = rows.length - shown.length

  return (
    <div
      role="group"
      aria-label={label}
      className={cn('flex h-full min-h-0 flex-col', className)}
    >
      <ol className="flex flex-col">
        {shown.map((row) => {
          const share = shareBasisPoints(row.value, group.value)
          const name = rowHref ? (
            <Link href={rowHref(row.key)} className="truncate hover:underline">
              {row.label}
            </Link>
          ) : (
            <span className="truncate">{row.label}</span>
          )

          return (
            <li
              key={row.key}
              data-slot="ranked-row"
              className="border-divider flex min-h-11 flex-col justify-center gap-1.5 border-b py-2 last:border-b-0"
            >
              <div className="text-body flex items-baseline justify-between gap-4">
                <span className="text-fg-muted flex min-w-0">{name}</span>
                <span className="text-fg shrink-0 font-medium tabular-nums">
                  {formatMetricValue(row.value, ok.unit, code)}
                </span>
              </div>
              <div aria-hidden="true" className="ds-meter h-[3px]">
                <div
                  data-slot="share"
                  className="bg-data h-full rounded-(--console-radius-pill)"
                  style={{ width: `${share / 100}%` }}
                />
              </div>
            </li>
          )
        })}
      </ol>
      {hidden > 0 &&
        (moreHref ? (
          <Link
            href={moreHref}
            className="text-small text-fg-muted mt-2 hover:underline"
          >
            {hidden} more
          </Link>
        ) : (
          <span className="text-small text-fg-muted mt-2">{hidden} more</span>
        ))}
    </div>
  )
}

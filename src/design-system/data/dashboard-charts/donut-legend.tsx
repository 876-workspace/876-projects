import * as React from 'react'

import { cn } from '@/lib/utils'
import {
  type ChartResultProps,
  type ChartSize,
  defaultEmptyMessage,
  donutSlices,
  formatCompact,
  formatMetricValue,
  formatShare,
  groupCurrency,
  okResult,
  selectGroup,
  shareBasisPoints,
  toPlotNumber,
} from '@/components/ui/dashboard/charts/model'

import { chartTone } from '@/design-system/primitives/tone'

import { DashboardTileEmpty, DashboardTileUnavailable } from '../dashboard-tile'
import { FactList, FactRow } from '../fact-row'

export type DonutLegendProps = ChartResultProps & {
  size: ChartSize
}

/** Slices take the categorical order; "Other" stays the neutral grey. */
const OTHER = { tone: undefined, stroke: 'stroke-fg-faint', dot: 'bg-fg-faint' }
const GAP = 1.2

/** A breakdown of up to four slices plus "Other", with FactRow legend rows. */
export function DonutLegend({
  result,
  label,
  currency,
  emptyMessage,
  className,
  size,
}: DonutLegendProps) {
  const ok = okResult(result)
  if (!ok) return <DashboardTileUnavailable />
  const group = selectGroup(ok, currency)
  const compact = size === 'kpi' || size === 'card'
  // At card size the tile has no room for five legend rows: three slices plus Other.
  const slices = group ? donutSlices(group, compact ? 3 : 4) : []
  if (!group || slices.length === 0 || BigInt(group.value) <= 0n)
    return (
      <DashboardTileEmpty
        message={emptyMessage ?? defaultEmptyMessage(currency)}
      />
    )

  const code = groupCurrency(ok, group)
  const beside = !compact
  const styleOf = (index: number, other: boolean) =>
    other
      ? OTHER
      : {
          tone: chartTone(index),
          stroke: 'stroke-(--tone)',
          dot: 'bg-(--tone)',
        }
  const lengths = slices.map(
    (slice) => shareBasisPoints(slice.value, group.value) / 100
  )
  const arcs = slices.map((slice, index) => ({
    slice,
    index,
    start: lengths.slice(0, index).reduce((sum, length) => sum + length, 0),
    length: lengths[index]!,
  }))

  return (
    <div
      role="group"
      aria-label={`${label}: ${formatMetricValue(group.value, ok.unit, code)}`}
      className={cn(
        'flex h-full min-h-0 gap-4',
        beside ? 'flex-row items-center' : 'flex-col items-center',
        className
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          'relative shrink-0',
          compact ? 'size-24' : 'size-[132px]'
        )}
      >
        <svg viewBox="0 0 40 40" className="size-full -rotate-90">
          <circle
            cx="20"
            cy="20"
            r="15.9155"
            fill="none"
            strokeWidth={6}
            className="stroke-raised"
          />
          {arcs.map(({ slice, index, start, length }) => (
            <circle
              key={slice.key}
              cx="20"
              cy="20"
              r="15.9155"
              fill="none"
              strokeWidth={6}
              pathLength={100}
              strokeDasharray={`${Math.max(0, length - GAP)} ${100 - Math.max(0, length - GAP)}`}
              strokeDashoffset={-(start + GAP / 2)}
              data-tone={styleOf(index, slice.other).tone}
              className={styleOf(index, slice.other).stroke}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-body text-fg font-medium tabular-nums">
            {formatCompact(
              toPlotNumber(group.value, ok.unit, code),
              ok.unit,
              code
            )}
          </span>
          <span className="text-caption text-fg-muted">Total</span>
        </div>
      </div>
      <FactList className="w-full min-w-0 flex-1">
        {slices.map((slice, index) => (
          <FactRow
            key={slice.key}
            label={
              <span className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden="true"
                  data-tone={styleOf(index, slice.other).tone}
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    styleOf(index, slice.other).dot
                  )}
                />
                <span className="truncate">{slice.label}</span>
              </span>
            }
            value={
              <>
                {formatMetricValue(slice.value, ok.unit, code)}{' '}
                <span className="text-fg-muted text-small">
                  {formatShare(shareBasisPoints(slice.value, group.value))}
                </span>
              </>
            }
            className="min-h-9"
          />
        ))}
      </FactList>
    </div>
  )
}

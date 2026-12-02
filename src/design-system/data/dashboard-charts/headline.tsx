import * as React from 'react'

import type { MetricDirection } from '@/lib/metrics/definition'
import {
  metricChangeBasisPoints,
  metricChangeTone,
} from '@/lib/metrics/result'
import { cn } from '@/lib/utils'
import {
  type ChartResultProps,
  type ChartSize,
  defaultEmptyMessage,
  describeChange,
  formatMetricValue,
  groupCurrency,
  okResult,
  selectGroup,
  trendPoints,
} from '@/components/ui/dashboard/charts/model'
import { SrTable } from '@/components/ui/dashboard/charts/sr-table'

import { DeltaPill } from '@/design-system/primitives/delta-pill'

import { DashboardTileEmpty, DashboardTileUnavailable } from '../dashboard-tile'
import { Stat } from '../stat'
import { HatchColumns } from './hatch-columns'

export type HeadlineProps = ChartResultProps & {
  direction: MetricDirection
  size: ChartSize
  /** "vs Sep 14 to 20", built by the host from the comparison window. */
  comparisonLabel?: string
}

/** Stat with a DeltaPill beneath, and hatch bars (card) or a trend (half and wider) under it. */
export function Headline({
  result,
  label,
  currency,
  emptyMessage,
  className,
  direction,
  size,
  comparisonLabel,
}: HeadlineProps) {
  const ok = okResult(result)
  if (!ok) return <DashboardTileUnavailable />
  const group = selectGroup(ok, currency)
  if (!group)
    return (
      <DashboardTileEmpty
        message={emptyMessage ?? defaultEmptyMessage(currency)}
      />
    )

  const code = groupCurrency(ok, group)
  const text = formatMetricValue(group.value, ok.unit, code)
  const change = describeChange(
    metricChangeBasisPoints(group.value, group.previous)
  )
  const points = trendPoints(ok, group)
  const columns = points.map((point) => ({
    key: String(point.start),
    label: point.label,
    previous: point.previous,
    values: [
      {
        name: 'Current',
        value: point.current,
        tone: 'info' as const,
        text: point.currentText,
      },
    ],
  }))
  const wide = size !== 'kpi' && size !== 'card'

  return (
    <div
      role="group"
      aria-label={`${label}: ${text}`}
      className={cn('flex h-full min-h-0 flex-col gap-3', className)}
    >
      <Stat
        label={<span className="sr-only">{label}</span>}
        value={text}
        variant={size === 'kpi' ? 'default' : 'hero'}
        delta={
          change ? (
            <DeltaPill
              direction={change.direction}
              tone={metricChangeTone(direction, change.basisPoints)}
            >
              {change.text}
              <span className="sr-only">
                {change.direction === 'up' ? ' increase' : ' decrease'}
              </span>
            </DeltaPill>
          ) : undefined
        }
        hint={change ? comparisonLabel : undefined}
      />
      {size !== 'kpi' && columns.length > 0 && (
        <>
          <HatchColumns
            columns={columns}
            height={wide ? 72 : 48}
            showTicks={wide}
            className="mt-auto"
          />
          <SrTable
            caption={`${label} by period`}
            columns={['Period', 'Current', 'Previous']}
            rows={points.map((p) => [
              p.label,
              p.currentText,
              p.previousText ?? '—',
            ])}
          />
        </>
      )}
    </div>
  )
}

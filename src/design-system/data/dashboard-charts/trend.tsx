import * as React from 'react'

import { cn } from '@/lib/utils'
import {
  type ChartResultProps,
  type ChartSize,
  defaultEmptyMessage,
  okResult,
  selectGroup,
  trendPoints,
} from '@/components/ui/dashboard/charts/model'
import { SrTable } from '@/components/ui/dashboard/charts/sr-table'

import { DashboardTileEmpty, DashboardTileUnavailable } from '../dashboard-tile'
import { HatchColumns } from './hatch-columns'

export type TrendProps = ChartResultProps & {
  size: ChartSize
}

/** Hatch columns per bucket (current bucket solid) with the previous period as a dashed line. */
export function Trend({
  result,
  label,
  currency,
  emptyMessage,
  className,
  size,
}: TrendProps) {
  const ok = okResult(result)
  if (!ok) return <DashboardTileUnavailable />
  const group = selectGroup(ok, currency)
  const points = group ? trendPoints(ok, group) : []
  if (points.length === 0)
    return (
      <DashboardTileEmpty
        message={emptyMessage ?? defaultEmptyMessage(currency)}
      />
    )

  return (
    <div
      role="group"
      aria-label={`${label} over time`}
      className={cn('flex h-full min-h-0 flex-col justify-end', className)}
    >
      <HatchColumns
        height={size === 'kpi' || size === 'card' ? 96 : 140}
        columns={points.map((point) => ({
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
        }))}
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
    </div>
  )
}

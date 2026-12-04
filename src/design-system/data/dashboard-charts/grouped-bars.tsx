import * as React from 'react'

import type { MetricResult } from '@876/projects/metrics'
import { cn } from '@/lib/utils'
import {
  type ChartSize,
  defaultEmptyMessage,
  formatBucketLabel,
  formatMetricValue,
  groupCurrency,
  okResult,
  selectGroup,
  toPlotNumber,
} from '@/components/ui/dashboard/charts/model'
import { SrTable } from '@/components/ui/dashboard/charts/sr-table'

import { DashboardTileEmpty, DashboardTileUnavailable } from '../dashboard-tile'
import { chartTone } from '@/design-system/primitives/tone'
import { HatchColumns } from './hatch-columns'

export type GroupedSeries = {
  /** kebab-case. */
  key: string
  label: string
  result: MetricResult
  /** False for a total that is not drawn, such as net cash. Defaults to true. */
  plot?: boolean
}

export type GroupedBarsProps = {
  series: GroupedSeries[]
  label: string
  size: ChartSize
  currency?: string | null
  emptyMessage?: string
  className?: string
}

/** Two or three flows per bucket, with each flow's total beside (wide) or below (half) the chart. */
export function GroupedBars({
  series,
  label,
  size,
  currency,
  emptyMessage,
  className,
}: GroupedBarsProps) {
  const resolved = series.map((entry, index) => ({
    entry,
    ok: okResult(entry.result),
    tone: chartTone(index),
  }))
  if (resolved.some((item) => !item.ok)) return <DashboardTileUnavailable />

  const items = resolved.map((item) => {
    const ok = item.ok!
    const group = selectGroup(ok, currency)

    return { ...item, ok, group, code: group ? groupCurrency(ok, group) : null }
  })
  const plotted = items.filter(
    (item) => item.entry.plot !== false && item.group
  )
  const starts = [
    ...new Set(
      plotted.flatMap((item) => (item.group!.series ?? []).map((b) => b.start))
    ),
  ].sort((a, b) => a - b)
  if (starts.length === 0)
    return (
      <DashboardTileEmpty
        message={emptyMessage ?? defaultEmptyMessage(currency)}
      />
    )

  const columns = starts.map((start) => {
    const first = plotted[0]!

    return {
      key: String(start),
      label: formatBucketLabel(
        start,
        first.ok.granularity ?? 'day',
        first.ok.window.timezone
      ),
      values: plotted.map((item) => {
        const bucket = item.group!.series?.find((b) => b.start === start)

        return {
          name: item.entry.label,
          tone: item.tone,
          value: bucket
            ? toPlotNumber(bucket.value, item.ok.unit, item.code)
            : 0,
          text: bucket
            ? formatMetricValue(bucket.value, item.ok.unit, item.code)
            : '—',
        }
      }),
    }
  })
  const beside = size === 'wide' || size === 'full'

  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'flex h-full min-h-0 gap-4',
        beside ? 'flex-row' : 'flex-col',
        className
      )}
    >
      <HatchColumns
        columns={columns}
        height={beside ? 128 : 96}
        className="min-w-0 flex-1 justify-end"
      />
      <dl
        className={cn(
          'flex gap-4',
          beside
            ? 'w-[168px] shrink-0 flex-col justify-center'
            : 'flex-row flex-wrap'
        )}
      >
        {items.map((item) => (
          <div key={item.entry.key} className="flex min-w-0 flex-col gap-0.5">
            <dt
              data-tone={item.tone}
              className="text-small flex items-center gap-1.5 text-(--tone-fg)"
            >
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full bg-(--tone)"
              />
              {item.entry.label}
            </dt>
            <dd className="text-heading text-fg tabular-nums">
              {item.group
                ? formatMetricValue(item.group.value, item.ok.unit, item.code)
                : '—'}
            </dd>
          </div>
        ))}
      </dl>
      <SrTable
        caption={`${label} by period`}
        columns={['Period', ...plotted.map((item) => item.entry.label)]}
        rows={columns.map((column) => [
          column.label,
          ...column.values.map((value) => value.text),
        ])}
      />
    </div>
  )
}

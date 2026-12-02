'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'
import { pickTickIndexes } from '@/components/ui/dashboard/charts/model'

import type { HatchTone } from '../hatch-bar'

export type HatchColumn = {
  key: string
  label: string
  /** One entry per series, in order. */
  values: Array<{ value: number; tone: HatchTone; text: string; name: string }>
  /** The previous period's value for the dashed line; null draws a gap. */
  previous?: number | null
}

/**
 * Columns per bucket: finished buckets solid, the current (last) bucket hatched
 * because it is still filling (D06: stripes only for unfinished parts and
 * estimates), and the previous period as a dashed line across them. Plain HTML
 * and one SVG, so both themes follow the tokens with no chart library.
 */
export function HatchColumns({
  columns,
  height,
  showTicks = true,
  className,
}: {
  columns: HatchColumn[]
  height: number
  showTicks?: boolean
  className?: string
}) {
  const [active, setActive] = React.useState<number | null>(null)
  const max = Math.max(
    1,
    ...columns.flatMap((column) => [
      ...column.values.map((entry) => entry.value),
      column.previous ?? 0,
    ])
  )
  const ticks = new Set(showTicks ? pickTickIndexes(columns.length) : [])
  const slot = 100 / columns.length
  const previousPoints = columns
    .map((column, index) =>
      column.previous == null
        ? null
        : `${(index + 0.5) * slot},${height - (Math.max(0, column.previous) / max) * height}`
    )
    .filter((point): point is string => point !== null)
  const hovered = active === null ? null : columns[active]

  return (
    <div
      aria-hidden="true"
      data-slot="hatch-columns"
      className={cn('relative flex min-w-0 flex-col gap-1.5', className)}
    >
      <div className="relative" style={{ height }}>
        <div className="absolute inset-0 flex items-end">
          {columns.map((column, index) => {
            const current = index === columns.length - 1

            return (
              <div
                key={column.key}
                className="flex h-full min-w-0 flex-1 items-end justify-center gap-0.5 px-px"
                onMouseEnter={() => setActive(index)}
                onMouseLeave={() => setActive(null)}
              >
                {column.values.map((entry) => {
                  const barHeight = Math.max(
                    entry.value > 0 ? 2 : 0,
                    (Math.max(0, entry.value) / max) * height
                  )

                  return (
                    <div
                      key={entry.name}
                      data-current={current ? 'true' : undefined}
                      data-tone={entry.tone}
                      className={cn(
                        'w-full max-w-4 min-w-px rounded-t-[3px]',
                        current
                          ? 'ds-hatch'
                          : entry.tone === 'estimate'
                            ? 'bg-data-tint'
                            : 'bg-(--tone)'
                      )}
                      style={{ height: barHeight }}
                    />
                  )
                })}
              </div>
            )
          })}
        </div>
        {previousPoints.length > 1 && (
          <svg
            viewBox={`0 0 100 ${height}`}
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
          >
            <polyline
              points={previousPoints.join(' ')}
              fill="none"
              className="stroke-fg-muted"
              strokeWidth={1.5}
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
        {hovered && (
          <div
            className="bg-raised text-caption text-fg rounded-pill shadow-raised pointer-events-none absolute -top-2 z-10 -translate-y-full px-3 py-1.5 whitespace-nowrap"
            style={{
              left: `${Math.min(80, Math.max(0, (active! + 0.5) * slot - 10))}%`,
            }}
          >
            <span className="font-medium">{hovered.label}</span>
            {hovered.values.map((entry) => (
              <span
                key={entry.name}
                className="text-fg-muted ml-2 tabular-nums"
              >
                {entry.name} {entry.text}
              </span>
            ))}
          </div>
        )}
      </div>
      {showTicks && (
        <div className="text-caption text-fg-faint flex">
          {columns.map((column, index) => (
            <span
              key={column.key}
              className="flex-1 truncate text-center"
              style={{ visibility: ticks.has(index) ? 'visible' : 'hidden' }}
            >
              {column.label}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'
import { pickTickIndexes } from '@/components/ui/dashboard/charts/model'

import type { HatchTone } from '../hatch-bar'

export type HatchColumn = {
  key: string
  label: string
  /** A shorter label for the axis below stacked columns. */
  tick?: string
  /** One entry per series, in order. */
  values: Array<{ value: number; tone: HatchTone; text: string; name: string }>
  /** The previous period's value for the dashed line; null draws a gap. */
  previous?: number | null
  /** What a column without values says. */
  empty?: string
}

/** Phones have room for fewer dates. */
const PHONE_TICKS = 4

/** The dates below narrow columns: they may be wider than their column. */
function SpacedTicks({ columns }: { columns: HatchColumn[] }) {
  const wide = new Set(pickTickIndexes(columns.length))
  const phone = new Set(pickTickIndexes(columns.length, PHONE_TICKS))
  return (
    <div className="text-caption text-fg-faint relative h-4">
      {columns.map((column, index) =>
        wide.has(index) || phone.has(index) ? (
          <span
            key={column.key}
            className={cn(
              'absolute top-0 whitespace-nowrap',
              index === 0
                ? ''
                : index === columns.length - 1
                  ? '-translate-x-full'
                  : '-translate-x-1/2',
              !phone.has(index) && 'max-md:hidden',
              !wide.has(index) && 'md:hidden'
            )}
            style={{
              left: `${
                index === 0
                  ? 0
                  : index === columns.length - 1
                    ? 100
                    : ((index + 0.5) * 100) / columns.length
              }%`,
            }}
          >
            {column.tick ?? column.label}
          </span>
        ) : null
      )}
    </div>
  )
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
  stacked = false,
  filling = true,
  className,
}: {
  columns: HatchColumn[]
  height: number
  showTicks?: boolean
  /** Puts the series on top of each other, the first one at the bottom. */
  stacked?: boolean
  /** False when the last bucket is over too, so it is solid like the others. */
  filling?: boolean
  className?: string
}) {
  const [active, setActive] = React.useState<number | null>(null)
  const max = Math.max(
    stacked ? Number.MIN_VALUE : 1,
    ...columns.flatMap((column) => [
      ...(stacked
        ? [column.values.reduce((sum, { value }) => sum + value, 0)]
        : column.values.map((entry) => entry.value)),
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
            const current = filling && index === columns.length - 1

            return (
              <div
                key={column.key}
                className={cn(
                  'flex h-full min-w-0 flex-1 px-px',
                  stacked
                    ? 'flex-col-reverse items-center'
                    : 'items-end justify-center gap-0.5'
                )}
                onMouseEnter={() => setActive(index)}
                onMouseLeave={() => setActive(null)}
              >
                {column.values.map((entry, position) => {
                  const barHeight = Math.max(
                    entry.value > 0 ? (stacked ? 1 : 2) : 0,
                    (Math.max(0, entry.value) / max) * height
                  )

                  return (
                    <div
                      key={`${position} ${entry.name}`}
                      data-current={current ? 'true' : undefined}
                      data-tone={entry.tone}
                      className={cn(
                        'w-full min-w-px',
                        stacked
                          ? 'max-w-8 last:rounded-t-[3px]'
                          : 'max-w-4 rounded-t-[3px]',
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
            className={cn(
              'bg-raised text-caption text-fg shadow-raised pointer-events-none absolute z-10 whitespace-nowrap',
              stacked
                ? 'rounded-panel top-0 flex max-w-48 flex-col gap-0.5 px-3 py-2'
                : 'rounded-pill -top-2 -translate-y-full px-3 py-1.5'
            )}
            style={
              // Beside its column, on the side that has room.
              stacked
                ? active! < columns.length / 2
                  ? { left: `${(active! + 1) * slot}%` }
                  : { right: `${100 - active! * slot}%` }
                : {
                    left: `${Math.min(80, Math.max(0, (active! + 0.5) * slot - 10))}%`,
                  }
            }
          >
            <span className="font-medium">{hovered.label}</span>
            {hovered.values.map((entry, position) => (
              <span
                key={`${position} ${entry.name}`}
                className={cn(
                  'text-fg-muted tabular-nums',
                  stacked ? 'flex min-w-0 justify-between gap-3' : 'ml-2'
                )}
              >
                {stacked ? (
                  <>
                    <span className="truncate">{entry.name}</span>
                    <span>{entry.text}</span>
                  </>
                ) : (
                  `${entry.name} ${entry.text}`
                )}
              </span>
            ))}
            {hovered.values.length === 0 && hovered.empty && (
              <span className="text-fg-muted">{hovered.empty}</span>
            )}
          </div>
        )}
      </div>
      {showTicks && stacked && <SpacedTicks columns={columns} />}
      {showTicks && !stacked && (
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

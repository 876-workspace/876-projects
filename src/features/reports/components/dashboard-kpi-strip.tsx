import type * as React from 'react'

import { cn } from '@/lib/utils'
import { DeltaPill } from '@/design-system/primitives/delta-pill'
import { Stat } from '@/design-system/data/stat'
import type { KpiDelta } from '../dashboard-metrics'

export type DashboardKpiItem = {
  key: string
  label: string
  value: React.ReactNode
  valueTone?: 'bad' | 'good' | 'warn'
  delta?: KpiDelta | null
  hint?: React.ReactNode
}

const VALUE_TONE_CLASS = {
  bad: 'text-bad',
  good: 'text-good',
  warn: 'text-warn',
} as const

const GRID_COLS_CLASS: Record<number, string> = {
  1: 'md:grid-cols-1',
  2: 'md:grid-cols-2',
  3: 'md:grid-cols-3',
  4: 'md:grid-cols-2 lg:grid-cols-4',
  5: 'md:grid-cols-3 lg:grid-cols-5',
}

/**
 * Dense horizontal KPI strip built on Console's `Stat` and `DeltaPill`.
 * Desktop displays hairline-divided columns inside a Console panel; phone
 * scrolls horizontally so every figure stays compact and scannable.
 */
export function DashboardKpiStrip({
  items,
  label = 'Key figures',
  className,
}: {
  items: readonly DashboardKpiItem[]
  label?: string
  className?: string
}) {
  if (items.length === 0) return null
  const colsClass =
    GRID_COLS_CLASS[Math.min(5, Math.max(1, items.length))] ??
    'md:grid-cols-2 lg:grid-cols-4'

  return (
    <section
      data-console-ds=""
      data-slot="dashboard-kpi-strip"
      aria-label={label}
      className={cn(
        'bg-panel border-line rounded-card overflow-hidden border shadow-(--console-shadow-card)',
        className
      )}
    >
      <div
        className={cn(
          'divide-divider max-md:flex max-md:snap-x max-md:snap-mandatory max-md:divide-x max-md:overflow-x-auto md:grid md:divide-x',
          colsClass
        )}
      >
        {items.map((item) => (
          <div
            key={item.key}
            data-slot="dashboard-kpi-item"
            className="min-w-0 px-4 py-3.5 max-md:min-w-[164px] max-md:shrink-0 max-md:snap-start md:px-5 md:py-4"
          >
            <Stat
              label={item.label}
              value={
                item.valueTone ? (
                  <span className={VALUE_TONE_CLASS[item.valueTone]}>
                    {item.value}
                  </span>
                ) : (
                  item.value
                )
              }
              delta={
                item.delta ? (
                  <DeltaPill
                    direction={item.delta.direction}
                    tone={item.delta.tone}
                  >
                    {item.delta.text}
                    <span className="sr-only">
                      {item.delta.direction === 'up'
                        ? ' increase'
                        : ' decrease'}
                    </span>
                  </DeltaPill>
                ) : undefined
              }
              hint={item.hint}
            />
          </div>
        ))}
      </div>
    </section>
  )
}

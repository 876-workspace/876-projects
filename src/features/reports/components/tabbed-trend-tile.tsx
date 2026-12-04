'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'
import type { MetricResult } from '@876/projects/metrics'
import type { ChartSize } from '@/components/ui/dashboard/charts/model'
import { DashboardTile } from '@/design-system/data/dashboard-tile'
import { Trend } from '@/design-system/data/dashboard-charts/trend'

export type TrendSeriesTab = {
  key: string
  label: string
  result: MetricResult
  currency?: string | null
  emptyMessage?: string
  periodLabel?: string
}

export type TabbedTrendTileProps = {
  title: string
  tabs: readonly TrendSeriesTab[]
  size?: ChartSize
  period?: React.ReactNode
  footer?: React.ReactNode
  className?: string
}

/**
 * Full-width or grid Console `DashboardTile` wrapping Console's `Trend` chart
 * (`HatchColumns` + hover tooltip + `<SrTable>`), with optional inline series tabs.
 */
export function TabbedTrendTile({
  title,
  tabs,
  size = 'full',
  period,
  footer,
  className,
}: TabbedTrendTileProps) {
  const [selectedKey, setSelectedKey] = React.useState(tabs[0]?.key ?? '')
  const activeTab = tabs.find((tab) => tab.key === selectedKey) ?? tabs[0]

  if (!activeTab) return null

  const tabSwitcher =
    tabs.length > 1 ? (
      <div
        role="tablist"
        aria-label={`${title} series`}
        className="ds-segmented h-(--console-control-sm)"
      >
        {tabs.map((tab) => {
          const active = tab.key === activeTab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedKey(tab.key)}
              className="ds-segment focus-visible:outline-info text-small px-2.5 focus-visible:outline-2 focus-visible:outline-offset-1"
            >
              {tab.label}
            </button>
          )
        })}
      </div>
    ) : undefined

  return (
    <DashboardTile
      title={title}
      period={activeTab.periodLabel ?? period}
      action={tabSwitcher}
      footer={footer}
      className={cn(className)}
    >
      <Trend
        result={activeTab.result}
        label={activeTab.label}
        size={size}
        currency={activeTab.currency}
        emptyMessage={activeTab.emptyMessage}
        className="pt-8"
      />
    </DashboardTile>
  )
}

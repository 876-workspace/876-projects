'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'
import type { MetricResult } from '@876/projects/metrics'
import type { ChartSize } from '@/components/ui/dashboard/charts/model'
import { DashboardTile } from '@/design-system/data/dashboard-tile'
import { RankedList } from '@/design-system/data/dashboard-charts/ranked-list'

export type RankedListTab = {
  key: string
  label: string
  /** Quiet right-aligned unit/metric label in the card header (e.g. "Executions"). */
  metricLabel?: string
  result: MetricResult
  currency?: string | null
  emptyMessage?: string
  limit?: number
  moreHref?: string
  /** Serializable map of row key -> href, safe to pass across the RSC boundary. */
  rowHrefs?: Record<string, string>
}

export type TabbedRankedListTileProps = {
  /** Fallback accessible title when multiple tabs are shown, or visible heading for a single tab. */
  title: string
  tabs: readonly RankedListTab[]
  size?: ChartSize
  action?: React.ReactNode
  footer?: React.ReactNode
  className?: string
}

/**
 * Console ranked-list tile with optional inline header tabs (inspired by f09.png),
 * rendering Console's `RankedList` with hairline dividers and `.ds-meter` share bars.
 */
export function TabbedRankedListTile({
  title,
  tabs,
  size = 'card',
  action,
  footer,
  className,
}: TabbedRankedListTileProps) {
  const [selectedKey, setSelectedKey] = React.useState(tabs[0]?.key ?? '')
  const activeTab = tabs.find((tab) => tab.key === selectedKey) ?? tabs[0]
  const headingId = React.useId()

  if (!activeTab) return null

  const rowHref = activeTab.rowHrefs
    ? (key: string) => activeTab.rowHrefs?.[key] ?? ''
    : undefined

  // RankedList links every row when rowHref is provided, so only pass it
  // when every visible breakdown row resolves to a target URL.
  const canLinkAllRows =
    Boolean(activeTab.rowHrefs) &&
    activeTab.result.status === 'ok' &&
    (activeTab.result.groups[0]?.breakdown ?? []).every((row) =>
      Boolean(activeTab.rowHrefs?.[row.key])
    )

  const listNode = (
    <RankedList
      result={activeTab.result}
      label={activeTab.label}
      size={size}
      currency={activeTab.currency}
      emptyMessage={activeTab.emptyMessage}
      limit={activeTab.limit ?? 5}
      moreHref={activeTab.moreHref}
      rowHref={canLinkAllRows ? rowHref : undefined}
    />
  )

  if (tabs.length === 1) {
    return (
      <DashboardTile
        title={title}
        period={activeTab.metricLabel}
        action={action}
        footer={footer}
        className={className}
      >
        {listNode}
      </DashboardTile>
    )
  }

  return (
    <section
      data-console-ds=""
      data-slot="dashboard-tile"
      aria-labelledby={headingId}
      className={cn(
        'bg-panel border-line rounded-card text-body text-fg flex h-full flex-col overflow-hidden border shadow-(--console-shadow-card)',
        className
      )}
    >
      <header className="px-card flex items-center justify-between gap-3 pt-4">
        <h2 id={headingId} className="sr-only">
          {title}
        </h2>
        <div
          role="tablist"
          aria-label={title}
          className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1"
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
                className={cn(
                  'focus-visible:outline-info text-heading rounded-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
                  active
                    ? 'text-fg font-medium'
                    : 'text-fg-muted hover:text-fg font-normal'
                )}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
        {(activeTab.metricLabel || action) && (
          <div className="text-small text-fg-muted flex shrink-0 items-center gap-3">
            {activeTab.metricLabel ? (
              <span>{activeTab.metricLabel}</span>
            ) : null}
            {action}
          </div>
        )}
      </header>
      <div role="tabpanel" className="px-card min-h-0 flex-1 py-3">
        {listNode}
      </div>
      {footer ? (
        <footer className="px-card text-small pb-4">{footer}</footer>
      ) : null}
    </section>
  )
}

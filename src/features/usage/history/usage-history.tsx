'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import type { UsageFigures } from '@876/projects/contracts'

import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import { SegmentedControl } from '@/design-system/data/segmented-control'
import { UnavailableRegion } from '@/design-system/data/unavailable-region'
import {
  DashboardKpiStrip,
  type DashboardKpiItem,
} from '@/features/reports/components/dashboard-kpi-strip'
import { cn } from '@/lib/utils'

import { MovingNumber } from '../moving-number'
import { FigureValue, MissingFigure } from '../usage-figures'
import { usageNote } from '../work-usage-model'
import { UsageHistoryChart } from './usage-history-chart'
import { rangeText, UsageHistoryControls } from './usage-history-controls'
import {
  currenciesOf,
  historyColumns,
  historyFigures,
  historyRows,
  historySeries,
  holdsMeasure,
  percentText,
  type HistoryFigure,
  type HistoryUsage,
} from './usage-history-model'
import {
  HISTORY_BREAKDOWNS,
  HISTORY_MEASURES,
  historyHref,
  type HistoryMeasure,
  type HistoryView,
} from './usage-history-query'
import { UsageHistoryTable } from './usage-history-table'

const labelOf = <Value extends string>(
  options: readonly { value: Value; label: string }[],
  value: Value
) => options.find((option) => option.value === value)!.label

/** A money figure for each currency has the currency in its label too. */
function kpiItem(
  figure: HistoryFigure,
  figures: readonly HistoryFigure[]
): DashboardKpiItem {
  const several =
    figures.filter(({ label }) => label === figure.label).length > 1
  return {
    key: figure.key,
    label: several ? `${figure.label}, ${figure.currency}` : figure.label,
    value:
      figure.share && figure.value !== null ? (
        <MovingNumber value={Number(figure.value)} format={percentText} />
      ) : figure.value === null ? (
        <MissingFigure />
      ) : (
        <FigureValue value={figure.value} currency={figure.currency} />
      ),
    delta: figure.change,
  }
}

export type UsageHistoryProps = {
  view: HistoryView
  /** Null when it could not be loaded. */
  usage: HistoryUsage | null
  previous: UsageFigures | null
  tracked: boolean
  projects: { id: string; name: string }[]
  canEditSettings: boolean
  canOpenReports: boolean
}

/** What an organization used over a range of days, and where. */
export function UsageHistory({
  view,
  usage,
  previous,
  tracked,
  projects,
  canEditSettings,
  canOpenReports,
}: UsageHistoryProps) {
  const router = useRouter()
  const [pending, run] = useTransition()
  // A choice that the answer holds already. It ends with the next answer.
  const [chosen, setChosen] = useState<{
    view: HistoryView
    measure: HistoryMeasure
    currency: string | null
  } | null>(null)
  const { measure: wanted, currency: wantedCurrency } =
    chosen?.view === view ? chosen : view

  const paidIsOffered = usage?.total.restricted !== true
  const measure = wanted === 'paid' && !paidIsOffered ? 'api-value' : wanted
  const currencies = usage ? currenciesOf(usage.total, measure) : []
  const currency =
    currencies.find((code) => code === wantedCurrency) ?? currencies[0] ?? null

  /** Shows another part of the same answer, and keeps the URL in step. */
  const show = (next: { measure: HistoryMeasure; currency: string | null }) => {
    setChosen({ view, ...next })
    window.history.replaceState(null, '', historyHref({ ...view, ...next }))
  }
  const open = (change: Partial<HistoryView>) =>
    run(() =>
      router.push(
        historyHref({
          ...view,
          measure,
          currency: wantedCurrency,
          ...change,
        }),
        { scroll: false }
      )
    )

  const controls = (
    <div className="flex flex-col gap-1.5">
      <UsageHistoryControls
        view={view}
        measure={measure}
        paidIsOffered={paidIsOffered}
        projects={projects}
        onChange={open}
        onMeasureChange={(next) => {
          const codes = usage ? currenciesOf(usage.total, next) : []
          const code =
            codes.find((known) => known === currency) ?? codes[0] ?? null
          const choice = {
            measure: next,
            // One currency needs no choice, and none in the URL.
            currency: codes.length > 1 ? code : null,
          }
          if (usage && holdsMeasure(usage, next, code)) show(choice)
          else open(choice)
        }}
      />
      <p className="text-caption text-fg-muted">
        {rangeText(view)} · Days in UTC
      </p>
    </div>
  )
  const off = tracked ? null : (
    <Callout tone="neutral" role="status">
      Usage tracking is off for this organization.{' '}
      {canEditSettings ? (
        <Link href="/settings/agents" className="underline">
          Open the setting
        </Link>
      ) : null}
    </Callout>
  )

  if (!usage)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {controls}
        {off}
        <UnavailableRegion message="Usage could not be loaded." />
      </div>
    )
  if (usage.groups.length === 0)
    return (
      <div className="flex min-w-0 flex-col gap-4">
        {controls}
        {off ?? (
          <Card>
            <CardContent>
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>No usage in this period.</EmptyTitle>
                  {usage.total.executions > 0 ? (
                    <EmptyDescription>
                      {usageNote(usage.total)}
                    </EmptyDescription>
                  ) : null}
                </EmptyHeader>
              </Empty>
            </CardContent>
          </Card>
        )}
      </div>
    )

  const figures = historyFigures(usage.total, previous)
  const series = historySeries(usage, view, measure, currency)
  const note = usageNote(usage.total)
  const measureLabel = labelOf(HISTORY_MEASURES, measure)
  const breakdownLabel = labelOf(HISTORY_BREAKDOWNS, view.breakdown)
  const title = `${measureLabel} by ${breakdownLabel.toLowerCase()}`
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {controls}
      {off}
      <div
        aria-busy={pending}
        className={cn('flex min-w-0 flex-col gap-4', pending && 'opacity-60')}
      >
        <DashboardKpiStrip
          label="Usage in this period"
          items={figures.map((figure) => kpiItem(figure, figures))}
        />
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              {title}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {note ? <p className="text-small text-fg-muted">{note}</p> : null}
            {currencies.length > 1 ? (
              <SegmentedControl
                ariaLabel="Currency"
                className="self-start"
                options={currencies.map((code) => ({
                  value: code,
                  label: code,
                }))}
                value={currency!}
                onValueChange={(code) => show({ measure, currency: code })}
              />
            ) : null}
            <UsageHistoryChart
              label={title}
              columns={historyColumns(usage, view, series, measure, currency)}
              series={series}
              currency={currency}
              filling={view.endsToday}
            />
          </CardContent>
        </Card>
        <UsageHistoryTable
          rows={historyRows(usage, view, measure, currency)}
          breakdownLabel={breakdownLabel}
          measure={measure}
          showPaid={paidIsOffered}
          canOpenReports={canOpenReports}
        />
      </div>
    </div>
  )
}

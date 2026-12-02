import type { ReportPeriod } from '@/types/reporting'
import type { BudgetVarianceRow } from '@/features/reports/types'
import { formatMoney } from '@/features/finance/format-money'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { defineTile, resolveDashboard } from '@/lib/dashboards/layout'
import { formatDuration } from '../format-duration'
import {
  buildDurationRankedMetric,
  buildMoneyRankedMetric,
  computeDelta,
  previousPeriodOf,
} from '../dashboard-metrics'
import { BudgetVarianceTable } from './budget-variance-table.js'
import {
  DashboardKpiStrip,
  type DashboardKpiItem,
} from './dashboard-kpi-strip'
import { TabbedRankedListTile } from './tabbed-ranked-list-tile'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Dashboard } from '@/design-system/data/dashboard'

const BUDGET_TILES = [
  defineTile({
    key: 'budget-cost',
    title: 'Cost by project',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['project-actual-cost', 'project-budget-cost'],
  }),
  defineTile({
    key: 'budget-hours',
    title: 'Hours by project',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['project-actual-hours', 'project-budget-hours'],
  }),
] as const

const BUDGET_DASHBOARD = resolveDashboard(
  {
    key: 'reports-budget-variance',
    notices: [],
    actions: [],
    grid: [
      { tile: 'budget-cost', size: 'half' },
      { tile: 'budget-hours', size: 'half' },
    ],
  },
  BUDGET_TILES,
  { permissions: [], modules: [] }
)

function parseMinor(value: string | null): bigint | null {
  if (value === null) return null
  const trimmed = value.trim()
  if (!/^-?\d+$/.test(trimmed)) return null
  return BigInt(trimmed)
}

function summarizeBudget(rows: readonly BudgetVarianceRow[]) {
  const currencies = new Set(
    rows
      .map((row) => row.currency?.toUpperCase())
      .filter((code): code is string => Boolean(code))
  )
  const singleCurrency = currencies.size === 1 ? [...currencies][0]! : null
  let actualCostMinor = 0n
  let hasActualCost = false
  let varianceMinor = 0n
  let hasVariance = false
  let actualMinutes = 0
  let overBudget = 0

  for (const row of rows) {
    actualMinutes += row.actualMinutes
    const variance = parseMinor(row.varianceMinor)
    if (variance !== null && variance < 0n) overBudget += 1
    if (singleCurrency && row.currency?.toUpperCase() === singleCurrency) {
      const actual = parseMinor(row.actualCostMinor)
      if (actual !== null) {
        actualCostMinor += actual
        hasActualCost = true
      }
      if (variance !== null) {
        varianceMinor += variance
        hasVariance = true
      }
    }
  }

  return {
    currenciesCount: currencies.size,
    singleCurrency,
    actualCostMinor: hasActualCost ? actualCostMinor : null,
    varianceMinor: hasVariance ? varianceMinor : null,
    actualMinutes,
    overBudget,
  }
}

export async function BudgetVarianceData({
  orgId,
  userId,
  period,
}: {
  orgId: string
  userId: string
  period: ReportPeriod
}) {
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The budget variance report could not be loaded"
      >
        Your organization Membership could not be verified.
      </Callout>
    )

  const prev = previousPeriodOf(period)
  const [result, previousResult] = await Promise.all([
    projects.reports.budgetVariance(orgId, {
      from: period.from,
      to: period.to,
      actorMembershipId,
    }),
    prev
      ? projects.reports.budgetVariance(orgId, {
          from: prev.from,
          to: prev.to,
          actorMembershipId,
        })
      : Promise.resolve(null),
  ])

  if (result.error || !result.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The budget variance report could not be loaded"
      >
        {result.error?.message ??
          'The budget variance report could not be loaded.'}
      </Callout>
    )

  const rows = result.data.data
  const current = summarizeBudget(rows)
  const previous =
    previousResult && !previousResult.error && previousResult.data
      ? summarizeBudget(previousResult.data.data)
      : null
  const sameCurrencyPrev =
    current.singleCurrency &&
    previous?.singleCurrency === current.singleCurrency
      ? previous
      : null

  const kpis: DashboardKpiItem[] = [
    { key: 'projects', label: 'Projects', value: rows.length },
    {
      key: 'actual-cost',
      label: 'Actual cost',
      value:
        current.singleCurrency && current.actualCostMinor !== null
          ? formatMoney(
              current.actualCostMinor.toString(),
              current.singleCurrency
            )
          : '—',
      hint:
        current.currenciesCount > 1
          ? `${current.currenciesCount} currencies`
          : undefined,
      delta:
        current.actualCostMinor !== null
          ? computeDelta(
              current.actualCostMinor,
              sameCurrencyPrev?.actualCostMinor,
              'down-is-good'
            )
          : null,
    },
    {
      key: 'variance',
      label: 'Net variance',
      value:
        current.singleCurrency && current.varianceMinor !== null
          ? formatMoney(
              current.varianceMinor.toString(),
              current.singleCurrency
            )
          : '—',
      valueTone:
        current.varianceMinor !== null && current.varianceMinor < 0n
          ? 'bad'
          : undefined,
      hint:
        current.currenciesCount > 1
          ? 'Not summed across currencies'
          : undefined,
    },
    {
      key: 'actual-hours',
      label: 'Actual hours',
      value: formatDuration(current.actualMinutes),
      delta: computeDelta(
        current.actualMinutes,
        previous?.actualMinutes,
        'neutral'
      ),
    },
    {
      key: 'over-budget',
      label: 'Over budget',
      value: current.overBudget,
      valueTone: current.overBudget > 0 ? 'bad' : undefined,
      delta: computeDelta(
        current.overBudget,
        previous?.overBudget,
        'down-is-good'
      ),
    },
  ]

  const currencyCode = current.singleCurrency ?? 'USD'
  const actualCostMetric = buildMoneyRankedMetric(
    'project-actual-cost',
    currencyCode,
    current.singleCurrency
      ? rows.flatMap((row) => {
          const minor = parseMinor(row.actualCostMinor)
          return minor !== null &&
            row.currency?.toUpperCase() === current.singleCurrency
            ? [{ key: row.projectId, label: row.name, minor }]
            : []
        })
      : [],
    { period }
  )
  const budgetCostMetric = buildMoneyRankedMetric(
    'project-budget-cost',
    currencyCode,
    current.singleCurrency
      ? rows.flatMap((row) => {
          const minor = parseMinor(row.budgetMinor)
          return minor !== null &&
            row.currency?.toUpperCase() === current.singleCurrency
            ? [{ key: row.projectId, label: row.name, minor }]
            : []
        })
      : [],
    { period }
  )
  const actualHoursMetric = buildDurationRankedMetric(
    'project-actual-hours',
    rows.map((row) => ({
      key: row.projectId,
      label: row.name,
      value: row.actualMinutes,
    })),
    { period }
  )
  const budgetHoursMetric = buildDurationRankedMetric(
    'project-budget-hours',
    rows
      .filter((row) => row.budgetMinutes !== null)
      .map((row) => ({
        key: row.projectId,
        label: row.name,
        value: row.budgetMinutes!,
      })),
    { period }
  )

  const costEmptyMessage =
    current.currenciesCount > 1
      ? 'Projects use multiple currencies; see table below.'
      : 'No project costs recorded in this period.'

  return (
    <div className="flex flex-col gap-4">
      {rows.length > 0 ? (
        <>
          <DashboardKpiStrip
            items={kpis}
            label="Budget variance summary"
          />
          <Dashboard
            dashboard={BUDGET_DASHBOARD}
            renderTile={(tile, size) => {
              if (tile.key === 'budget-cost') {
                return (
                  <TabbedRankedListTile
                    title="Cost by project"
                    size={size}
                    tabs={[
                      {
                        key: 'actual-cost',
                        label: 'Actual cost',
                        metricLabel: current.singleCurrency ?? undefined,
                        result: actualCostMetric,
                        currency: current.singleCurrency,
                        emptyMessage: costEmptyMessage,
                      },
                      {
                        key: 'budget-cost',
                        label: 'Budget',
                        metricLabel: current.singleCurrency ?? undefined,
                        result: budgetCostMetric,
                        currency: current.singleCurrency,
                        emptyMessage: costEmptyMessage,
                      },
                    ]}
                  />
                )
              }
              return (
                <TabbedRankedListTile
                  title="Hours by project"
                  size={size}
                  tabs={[
                    {
                      key: 'actual-hours',
                      label: 'Actual hours',
                      metricLabel: 'Duration',
                      result: actualHoursMetric,
                      emptyMessage: 'No hours logged.',
                    },
                    {
                      key: 'budget-hours',
                      label: 'Budget hours',
                      metricLabel: 'Duration',
                      result: budgetHoursMetric,
                      emptyMessage: 'No hour budgets set.',
                    },
                  ]}
                />
              )
            }}
          />
        </>
      ) : null}

      <Card>
        <CardContent className="px-0">
          <BudgetVarianceTable report={result.data} />
        </CardContent>
      </Card>
    </div>
  )
}

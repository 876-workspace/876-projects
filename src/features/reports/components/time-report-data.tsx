import type { ReportPeriod, ReportGroup } from '@/types/reporting'
import type { TimeReportRow } from '@/features/reports/types'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { defineTile, resolveDashboard } from '@/lib/dashboards/layout'
import { formatDuration } from '../format-duration'
import {
  buildDurationRankedMetric,
  computeDelta,
  previousPeriodOf,
} from '../dashboard-metrics'
import { TimeReportTable } from './time-report-table.js'
import {
  DashboardKpiStrip,
  type DashboardKpiItem,
} from './dashboard-kpi-strip'
import { TabbedRankedListTile } from './tabbed-ranked-list-tile'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Dashboard } from '@/design-system/data/dashboard'
import { DashboardTile } from '@/design-system/data/dashboard-tile'
import { DonutLegend } from '@/design-system/data/dashboard-charts/donut-legend'

const TIME_TILES = [
  defineTile({
    key: 'time-ranked',
    title: 'Time by group',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['time-total', 'time-billable', 'time-non-billable'],
  }),
  defineTile({
    key: 'time-split',
    title: 'Billable split',
    kind: 'chart',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['time-split'],
  }),
] as const

const TIME_DASHBOARD = resolveDashboard(
  {
    key: 'reports-time',
    notices: [],
    actions: [],
    grid: [
      { tile: 'time-ranked', size: 'half' },
      { tile: 'time-split', size: 'half' },
    ],
  },
  TIME_TILES,
  { permissions: [], modules: [] }
)

function sumTime(rows: readonly TimeReportRow[]) {
  return rows.reduce(
    (acc, row) => ({
      billable: acc.billable + row.billableMinutes,
      nonBillable: acc.nonBillable + row.nonBillableMinutes,
      total: acc.total + row.billableMinutes + row.nonBillableMinutes,
    }),
    { billable: 0, nonBillable: 0, total: 0 }
  )
}

export async function TimeReportData({
  orgId,
  userId,
  period,
  groupBy,
}: {
  orgId: string
  userId: string
  period: ReportPeriod
  groupBy: ReportGroup
}) {
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The time report could not be loaded"
      >
        Your organization Membership could not be verified.
      </Callout>
    )

  const prev = previousPeriodOf(period)
  const [result, previousResult] = await Promise.all([
    projects.reports.time(orgId, {
      groupBy,
      from: period.from,
      to: period.to,
      actorMembershipId,
    }),
    prev
      ? projects.reports.time(orgId, {
          groupBy,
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
        label="The time report could not be loaded"
      >
        {result.error?.message ?? 'The time report could not be loaded.'}
      </Callout>
    )

  const rows = result.data.data
  const current = sumTime(rows)
  const previous =
    previousResult && !previousResult.error && previousResult.data
      ? sumTime(previousResult.data.data)
      : null

  const currentShare =
    current.total > 0 ? Math.round((current.billable / current.total) * 100) : null
  const previousShare =
    previous && previous.total > 0
      ? Math.round((previous.billable / previous.total) * 100)
      : null

  const kpis: DashboardKpiItem[] = [
    {
      key: 'total',
      label: 'Total logged',
      value: formatDuration(current.total),
      delta: computeDelta(current.total, previous?.total, 'up-is-good'),
    },
    {
      key: 'billable',
      label: 'Billable',
      value: formatDuration(current.billable),
      delta: computeDelta(current.billable, previous?.billable, 'up-is-good'),
    },
    {
      key: 'non-billable',
      label: 'Non-billable',
      value: formatDuration(current.nonBillable),
      delta: computeDelta(
        current.nonBillable,
        previous?.nonBillable,
        'neutral'
      ),
    },
    {
      key: 'share',
      label: 'Billable share',
      value: currentShare === null ? '—' : `${currentShare}%`,
      delta:
        currentShare !== null
          ? computeDelta(currentShare, previousShare, 'up-is-good')
          : null,
    },
  ]

  const totalRanked = buildDurationRankedMetric(
    'time-total',
    rows.map((row) => ({
      key: row.key,
      label: row.label,
      value: row.billableMinutes + row.nonBillableMinutes,
    })),
    { period }
  )
  const billableRanked = buildDurationRankedMetric(
    'time-billable',
    rows.map((row) => ({
      key: row.key,
      label: row.label,
      value: row.billableMinutes,
    })),
    { period }
  )
  const nonBillableRanked = buildDurationRankedMetric(
    'time-non-billable',
    rows.map((row) => ({
      key: row.key,
      label: row.label,
      value: row.nonBillableMinutes,
    })),
    { period }
  )
  const splitMetric = buildDurationRankedMetric(
    'time-split',
    [
      { key: 'billable', label: 'Billable', value: current.billable },
      {
        key: 'non-billable',
        label: 'Non-billable',
        value: current.nonBillable,
      },
    ],
    { period, denominatorMinutes: current.total }
  )

  return (
    <div className="flex flex-col gap-4">
      {rows.length > 0 ? (
        <>
          <DashboardKpiStrip items={kpis} label="Time report summary" />
          <Dashboard
            dashboard={TIME_DASHBOARD}
            renderTile={(tile, size) => {
              if (tile.key === 'time-ranked') {
                return (
                  <TabbedRankedListTile
                    title="Time by group"
                    size={size}
                    tabs={[
                      {
                        key: 'total',
                        label: 'Total',
                        metricLabel: 'Duration',
                        result: totalRanked,
                        emptyMessage: 'No time logged.',
                      },
                      {
                        key: 'billable',
                        label: 'Billable',
                        metricLabel: 'Duration',
                        result: billableRanked,
                        emptyMessage: 'No billable time logged.',
                      },
                      {
                        key: 'non-billable',
                        label: 'Non-billable',
                        metricLabel: 'Duration',
                        result: nonBillableRanked,
                        emptyMessage: 'No non-billable time logged.',
                      },
                    ]}
                  />
                )
              }
              return (
                <DashboardTile title="Billable split" period="Logged time">
                  <DonutLegend
                    result={splitMetric}
                    label="Billable split"
                    size={size}
                    emptyMessage="No time logged."
                  />
                </DashboardTile>
              )
            }}
          />
        </>
      ) : null}

      <Card>
        <CardContent className="px-0">
          <TimeReportTable report={result.data} />
        </CardContent>
      </Card>
    </div>
  )
}

import type { ReportPeriod } from '@/types/reporting'
import type { WorkloadRow } from '@/features/reports/types'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { defineTile, resolveDashboard } from '@/lib/dashboards/layout'
import { formatDuration } from '../format-duration'
import {
  buildCountRankedMetric,
  buildDurationRankedMetric,
  buildPercentRankedMetric,
  computeDelta,
  previousPeriodOf,
} from '../dashboard-metrics'
import { WorkloadTable } from './workload-table.js'
import {
  DashboardKpiStrip,
  type DashboardKpiItem,
} from './dashboard-kpi-strip'
import { TabbedRankedListTile } from './tabbed-ranked-list-tile'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Dashboard } from '@/design-system/data/dashboard'

const WORKLOAD_TILES = [
  defineTile({
    key: 'workload-hours',
    title: 'Hours by member',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['workload-logged', 'workload-planned', 'workload-capacity'],
  }),
  defineTile({
    key: 'workload-load',
    title: 'Load by member',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['workload-utilisation', 'workload-assigned'],
  }),
] as const

const WORKLOAD_DASHBOARD = resolveDashboard(
  {
    key: 'reports-workload',
    notices: [],
    actions: [],
    grid: [
      { tile: 'workload-hours', size: 'half' },
      { tile: 'workload-load', size: 'half' },
    ],
  },
  WORKLOAD_TILES,
  { permissions: [], modules: [] }
)

function summarizeWorkload(rows: readonly WorkloadRow[]) {
  return rows.reduce(
    (acc, row) => ({
      assigned: acc.assigned + row.assignedOpenItems,
      planned: acc.planned + row.plannedMinutes,
      logged: acc.logged + row.loggedMinutes,
      overCapacity:
        acc.overCapacity +
        (row.utilisationPercent !== null && row.utilisationPercent > 100
          ? 1
          : 0),
    }),
    { assigned: 0, planned: 0, logged: 0, overCapacity: 0 }
  )
}

export async function WorkloadReportData({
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
        label="The workload report could not be loaded"
      >
        Your organization Membership could not be verified.
      </Callout>
    )

  const prev = previousPeriodOf(period)
  const [result, previousResult] = await Promise.all([
    projects.reports.workload(orgId, {
      from: period.from,
      to: period.to,
      actorMembershipId,
    }),
    prev
      ? projects.reports.workload(orgId, {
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
        label="The workload report could not be loaded"
      >
        {result.error?.message ?? 'The workload report could not be loaded.'}
      </Callout>
    )

  const rows = result.data.data
  const current = summarizeWorkload(rows)
  const previous =
    previousResult && !previousResult.error && previousResult.data
      ? summarizeWorkload(previousResult.data.data)
      : null

  const kpis: DashboardKpiItem[] = [
    { key: 'members', label: 'Members', value: rows.length },
    {
      key: 'assigned',
      label: 'Assigned open',
      value: current.assigned,
      delta: computeDelta(current.assigned, previous?.assigned, 'neutral'),
    },
    {
      key: 'logged',
      label: 'Logged',
      value: formatDuration(current.logged),
      delta: computeDelta(current.logged, previous?.logged, 'up-is-good'),
    },
    {
      key: 'over-capacity',
      label: 'Over capacity',
      value: current.overCapacity,
      valueTone: current.overCapacity > 0 ? 'bad' : undefined,
      delta: computeDelta(
        current.overCapacity,
        previous?.overCapacity,
        'down-is-good'
      ),
    },
  ]

  const loggedMetric = buildDurationRankedMetric(
    'workload-logged',
    rows.map((row) => ({
      key: row.userId,
      label: row.label,
      value: row.loggedMinutes,
    })),
    { period }
  )
  const plannedMetric = buildDurationRankedMetric(
    'workload-planned',
    rows.map((row) => ({
      key: row.userId,
      label: row.label,
      value: row.plannedMinutes,
    })),
    { period }
  )
  const capacityMetric = buildDurationRankedMetric(
    'workload-capacity',
    rows
      .filter((row) => row.capacityMinutes !== null)
      .map((row) => ({
        key: row.userId,
        label: row.label,
        value: row.capacityMinutes!,
      })),
    { period }
  )
  const utilisationMetric = buildPercentRankedMetric(
    'workload-utilisation',
    rows
      .filter((row) => row.utilisationPercent !== null)
      .map((row) => ({
        key: row.userId,
        label: row.label,
        value: row.utilisationPercent!,
      })),
    { period }
  )
  const assignedMetric = buildCountRankedMetric(
    'workload-assigned',
    rows.map((row) => ({
      key: row.userId,
      label: row.label,
      value: row.assignedOpenItems,
    })),
    { period }
  )

  return (
    <div className="flex flex-col gap-4">
      {rows.length > 0 ? (
        <>
          <DashboardKpiStrip items={kpis} label="Workload summary" />
          <Dashboard
            dashboard={WORKLOAD_DASHBOARD}
            renderTile={(tile, size) => {
              if (tile.key === 'workload-hours') {
                return (
                  <TabbedRankedListTile
                    title="Hours by member"
                    size={size}
                    tabs={[
                      {
                        key: 'logged',
                        label: 'Logged',
                        metricLabel: 'Duration',
                        result: loggedMetric,
                        emptyMessage: 'No time logged.',
                      },
                      {
                        key: 'planned',
                        label: 'Planned',
                        metricLabel: 'Duration',
                        result: plannedMetric,
                        emptyMessage: 'No planned hours.',
                      },
                      {
                        key: 'capacity',
                        label: 'Capacity',
                        metricLabel: 'Duration',
                        result: capacityMetric,
                        emptyMessage: 'No member capacity set.',
                      },
                    ]}
                  />
                )
              }
              return (
                <TabbedRankedListTile
                  title="Load by member"
                  size={size}
                  tabs={[
                    {
                      key: 'utilisation',
                      label: 'Utilisation',
                      metricLabel: '% of capacity',
                      result: utilisationMetric,
                      emptyMessage: 'No member capacity set.',
                    },
                    {
                      key: 'assigned',
                      label: 'Assigned',
                      metricLabel: 'Open items',
                      result: assignedMetric,
                      emptyMessage: 'No assigned open items.',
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
          <WorkloadTable report={result.data} />
        </CardContent>
      </Card>
    </div>
  )
}

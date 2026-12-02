import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'
import { defineTile, resolveDashboard } from '@/lib/dashboards/layout'
import { ProjectHealthTable } from './project-health-table.js'
import { CsvExportLink } from './csv-export-link.js'
import {
  DashboardKpiStrip,
  type DashboardKpiItem,
} from './dashboard-kpi-strip'
import { TabbedRankedListTile } from './tabbed-ranked-list-tile'
import {
  buildCountRankedMetric,
  buildPercentRankedMetric,
} from '../dashboard-metrics'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { Dashboard } from '@/design-system/data/dashboard'

const HEALTH_TILES = [
  defineTile({
    key: 'project-progress',
    title: 'Progress & budget',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['project-progress', 'project-budget'],
  }),
  defineTile({
    key: 'project-load',
    title: 'Open & overdue work',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['project-open', 'project-overdue'],
  }),
] as const

const HEALTH_DASHBOARD = resolveDashboard(
  {
    key: 'reports-health',
    notices: [],
    actions: [],
    grid: [
      { tile: 'project-progress', size: 'half' },
      { tile: 'project-load', size: 'half' },
    ],
  },
  HEALTH_TILES,
  { permissions: [], modules: [] }
)

export async function HealthReportData({
  orgId,
  userId,
  projectHrefBase,
  exportHref,
}: {
  orgId: string
  userId: string
  projectHrefBase: string
  exportHref?: string
}) {
  const actorMembershipId = await resolveTeamActorMembershipId(orgId, userId)
  if (!actorMembershipId)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The health report could not be loaded"
      >
        Your organization Membership could not be verified.
      </Callout>
    )
  const result = await projects.reports.health(orgId, { actorMembershipId })

  if (result.error || !result.data)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="The health report could not be loaded"
      >
        {result.error?.message ?? 'The health report could not be loaded.'}
      </Callout>
    )

  const rows = result.data.data
  const onTrack = rows.filter((row) => row.health === 'on-track').length
  const flagged = rows.filter(
    (row) => row.health === 'at-risk' || row.health === 'off-track'
  ).length
  const totalOpen = rows.reduce((sum, row) => sum + row.openItems, 0)
  const totalOverdue = rows.reduce((sum, row) => sum + row.overdue, 0)

  const kpis: DashboardKpiItem[] = [
    { key: 'projects', label: 'Projects', value: rows.length },
    { key: 'on-track', label: 'On track', value: onTrack },
    {
      key: 'flagged',
      label: 'At risk / off track',
      value: flagged,
      valueTone: flagged > 0 ? 'bad' : undefined,
    },
    { key: 'open', label: 'Open items', value: totalOpen },
    {
      key: 'overdue',
      label: 'Overdue',
      value: totalOverdue,
      valueTone: totalOverdue > 0 ? 'bad' : undefined,
    },
  ]

  const progressMetric = buildPercentRankedMetric(
    'project-progress',
    rows
      .filter((row) => row.progressPercent !== null)
      .map((row) => ({
        key: row.projectId,
        label: row.name,
        value: row.progressPercent!,
      }))
  )
  const budgetMetric = buildPercentRankedMetric(
    'project-budget',
    rows
      .filter((row) => row.budgetConsumedPercent !== null)
      .map((row) => ({
        key: row.projectId,
        label: row.name,
        value: row.budgetConsumedPercent!,
      }))
  )
  const openMetric = buildCountRankedMetric(
    'project-open',
    rows.map((row) => ({
      key: row.projectId,
      label: row.name,
      value: row.openItems,
    }))
  )
  const overdueMetric = buildCountRankedMetric(
    'project-overdue',
    rows.map((row) => ({
      key: row.projectId,
      label: row.name,
      value: row.overdue,
    }))
  )

  return (
    <div className="flex flex-col gap-4">
      {rows.length > 0 ? (
        <>
          <DashboardKpiStrip items={kpis} label="Project health summary" />
          <Dashboard
            dashboard={HEALTH_DASHBOARD}
            renderTile={(tile, size) => {
              if (tile.key === 'project-progress') {
                return (
                  <TabbedRankedListTile
                    title="Project progress and budget"
                    size={size}
                    tabs={[
                      {
                        key: 'progress',
                        label: 'Progress',
                        metricLabel: '% complete',
                        result: progressMetric,
                        emptyMessage: 'No project progress recorded.',
                      },
                      {
                        key: 'budget',
                        label: 'Budget used',
                        metricLabel: '% used',
                        result: budgetMetric,
                        emptyMessage: 'No project budgets recorded.',
                      },
                    ]}
                  />
                )
              }
              return (
                <TabbedRankedListTile
                  title="Project open and overdue items"
                  size={size}
                  tabs={[
                    {
                      key: 'open',
                      label: 'Open items',
                      metricLabel: 'Items',
                      result: openMetric,
                      emptyMessage: 'No open items.',
                    },
                    {
                      key: 'overdue',
                      label: 'Overdue',
                      metricLabel: 'Items',
                      result: overdueMetric,
                      emptyMessage: 'No overdue items.',
                    },
                  ]}
                />
              )
            }}
          />
        </>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Project health
          </CardTitle>
          {exportHref ? (
            <CardAction>
              <CsvExportLink href={exportHref} download="health-report.csv" />
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent className="px-0">
          <ProjectHealthTable
            report={result.data}
            projectHrefBase={projectHrefBase}
          />
        </CardContent>
      </Card>
    </div>
  )
}

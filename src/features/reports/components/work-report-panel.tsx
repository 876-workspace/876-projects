import type { CountRow, WorkReport } from '@/features/reports/types'
import { defineTile, resolveDashboard } from '@/lib/dashboards/layout'
import { Card, CardContent } from '@/design-system/data/card'
import { Dashboard } from '@/design-system/data/dashboard'
import { DashboardTile } from '@/design-system/data/dashboard-tile'
import { RankedList } from '@/design-system/data/dashboard-charts/ranked-list'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'
import {
  buildCountRankedMetric,
  computeDelta,
} from '../dashboard-metrics'
import {
  DashboardKpiStrip,
  type DashboardKpiItem,
} from './dashboard-kpi-strip'

export type WorkReportPanelProps = {
  report: WorkReport
  previousReport?: WorkReport | null
}

const WORK_TILES = [
  defineTile({
    key: 'work-by-state',
    title: 'By state',
    kind: 'list',
    sizes: ['card'],
    defaultSize: 'card',
    zone: 'grid',
    metrics: ['work-by-state'],
  }),
  defineTile({
    key: 'work-by-type',
    title: 'By type',
    kind: 'list',
    sizes: ['card'],
    defaultSize: 'card',
    zone: 'grid',
    metrics: ['work-by-type'],
  }),
  defineTile({
    key: 'work-by-assignee',
    title: 'By assignee',
    kind: 'list',
    sizes: ['card'],
    defaultSize: 'card',
    zone: 'grid',
    metrics: ['work-by-assignee'],
  }),
] as const

const WORK_DASHBOARD = resolveDashboard(
  {
    key: 'reports-work',
    notices: [],
    actions: [],
    grid: [
      { tile: 'work-by-state', size: 'card' },
      { tile: 'work-by-type', size: 'card' },
      { tile: 'work-by-assignee', size: 'card' },
    ],
  },
  WORK_TILES,
  { permissions: [], modules: [] }
)

function toCountEntries(rows: readonly CountRow[]) {
  return rows.map((row) => ({
    key: row.key,
    label: row.label,
    value: row.count,
  }))
}

export function WorkReportPanel({
  report,
  previousReport = null,
}: WorkReportPanelProps) {
  if (report.total === 0) {
    return (
      <Card>
        <CardContent>
          <Empty>
            <EmptyHeader>
              <EmptyTitle>No items in this period</EmptyTitle>
              <EmptyDescription>
                Work completed in the selected period will appear here.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </CardContent>
      </Card>
    )
  }

  const kpis: DashboardKpiItem[] = [
    {
      key: 'items',
      label: 'Items',
      value: report.total,
      delta: computeDelta(report.total, previousReport?.total, 'up-is-good'),
    },
    {
      key: 'overdue',
      label: 'Overdue',
      value: report.overdue,
      valueTone: report.overdue > 0 ? 'bad' : undefined,
      delta: computeDelta(
        report.overdue,
        previousReport?.overdue,
        'down-is-good'
      ),
    },
    {
      key: 'states',
      label: 'Active states',
      value: report.byState.length,
    },
    {
      key: 'assignees',
      label: 'Assignees',
      value: report.byAssignee.length,
    },
  ]

  const metrics = {
    'work-by-state': buildCountRankedMetric(
      'work-by-state',
      toCountEntries(report.byState),
      { period: report.period }
    ),
    'work-by-type': buildCountRankedMetric(
      'work-by-type',
      toCountEntries(report.byType),
      { period: report.period }
    ),
    'work-by-assignee': buildCountRankedMetric(
      'work-by-assignee',
      toCountEntries(report.byAssignee),
      { period: report.period }
    ),
  } as const

  return (
    <div className="flex flex-col gap-4">
      <DashboardKpiStrip items={kpis} label="Work summary" />
      <Dashboard
        dashboard={WORK_DASHBOARD}
        renderTile={(tile, size) => (
          <DashboardTile title={tile.title}>
            <RankedList
              result={metrics[tile.key as keyof typeof metrics]}
              label={tile.title}
              size={size}
              limit={5}
              emptyMessage="No items"
            />
          </DashboardTile>
        )}
      />
    </div>
  )
}

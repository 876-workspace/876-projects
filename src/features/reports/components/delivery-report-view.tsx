'use client'

import type { ReactNode } from 'react'
import { useRouter } from 'next/navigation'

import type {
  DeliveryMetricFigure,
  DeliveryReport,
} from '@/features/reports/types'
import { defineTile, resolveDashboard } from '@/lib/dashboards/layout'
import { Dashboard } from '@/design-system/data/dashboard'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import {
  buildCountRankedMetric,
  buildTrendMetric,
  computeDelta,
} from '../dashboard-metrics'
import { CsvExportLink } from './csv-export-link.js'
import {
  DashboardKpiStrip,
  type DashboardKpiItem,
} from './dashboard-kpi-strip'
import { TabbedRankedListTile } from './tabbed-ranked-list-tile'
import { TabbedTrendTile } from './tabbed-trend-tile'

export type DeliveryFilterProjectOption = {
  id: string
  name: string
}

export type DeliveryFilterUnitOption = {
  id: string
  label: string
}

export type DeliveryReportViewProps = {
  report: DeliveryReport
  previousReport?: DeliveryReport | null
  projects: DeliveryFilterProjectOption[]
  units: DeliveryFilterUnitOption[]
  selectedProjectId?: string
  selectedUnit?: string
  /** When set, renders the single page `ResourceToolbar` with Filter + Period + Export. */
  title?: string
  description?: string
  exportHref?: string
  periodNav?: ReactNode
  subnav?: ReactNode
}

const DELIVERY_TILES = [
  defineTile({
    key: 'weekly-deployments',
    title: 'Weekly deployments',
    kind: 'chart',
    sizes: ['full'],
    defaultSize: 'full',
    zone: 'grid',
    metrics: ['delivery-deployments', 'delivery-failures'],
  }),
  defineTile({
    key: 'delivery-weeks',
    title: 'Busiest weeks',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['delivery-weeks-deployments', 'delivery-weeks-failures'],
  }),
  defineTile({
    key: 'delivery-samples',
    title: 'Metric samples',
    kind: 'list',
    sizes: ['half'],
    defaultSize: 'half',
    zone: 'grid',
    metrics: ['delivery-metric-samples'],
  }),
] as const

const DELIVERY_DASHBOARD = resolveDashboard(
  {
    key: 'reports-delivery',
    notices: [],
    actions: [],
    grid: [
      { tile: 'weekly-deployments', size: 'full' },
      { tile: 'delivery-weeks', size: 'half' },
      { tile: 'delivery-samples', size: 'half' },
    ],
  },
  DELIVERY_TILES,
  { permissions: [], modules: [] }
)

function formatDurationSeconds(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  const remMinutes = minutes % 60
  if (hours < 24)
    return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`
  const days = Math.floor(hours / 24)
  const remHours = hours % 24
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`
}

function formatShortWeek(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function figureHint(figure: DeliveryMetricFigure): string {
  if (figure.value === null)
    return figure.reason ?? 'Not enough deployments yet'
  // TODO(guidance): Sample count caption has no copy in guidance/ui-copy.md.
  return `Based on ${figure.sampleSize} samples`
}

function scaledFigureDelta(
  current: DeliveryMetricFigure,
  previous: DeliveryMetricFigure | null | undefined,
  scale: number,
  direction: 'up-is-good' | 'down-is-good'
) {
  if (current.value === null || previous?.value === null || !previous)
    return null
  return computeDelta(
    Math.round(current.value * scale),
    Math.round(previous.value * scale),
    direction
  )
}

export function DeliveryReportView({
  report,
  previousReport = null,
  projects,
  units,
  selectedProjectId,
  selectedUnit,
  title,
  description,
  exportHref,
  periodNav,
  subnav,
}: DeliveryReportViewProps) {
  const router = useRouter()

  function updateFilters(next: { projectId?: string; unit?: string }) {
    const search = new URLSearchParams({
      from: String(report.period.from),
      to: String(report.period.to),
    })
    if (next.projectId) search.set('projectId', next.projectId)
    if (next.unit) search.set('unit', next.unit)
    router.push(`/reports/delivery?${search.toString()}`)
  }

  const activeChips: ActiveFilterChip[] = []
  if (selectedProjectId) {
    const project = projects.find((p) => p.id === selectedProjectId)
    activeChips.push({
      id: 'projectId',
      field: 'Project',
      value: project?.name ?? selectedProjectId,
      onRemove: () => updateFilters({ projectId: undefined, unit: undefined }),
      removeLabel: 'Remove project filter',
    })
  }
  if (selectedUnit) {
    const unitOption = units.find((u) => u.id === selectedUnit)
    activeChips.push({
      id: 'unit',
      field: 'Unit',
      value: unitOption?.label ?? selectedUnit,
      onRemove: () =>
        updateFilters({ projectId: selectedProjectId, unit: undefined }),
      removeLabel: 'Remove unit filter',
    })
  }

  const clearAll = () => updateFilters({ projectId: undefined, unit: undefined })

  const filterMenu = (
    <ListFilterMenu
      label="Filter"
      activeCount={activeChips.length}
      onClear={activeChips.length > 0 ? clearAll : undefined}
    >
      <FilterField label="Project">
        <NativeSelect
          aria-label="Project filter"
          value={selectedProjectId ?? ''}
          onChange={(e) =>
            updateFilters({
              projectId: e.target.value || undefined,
              unit: undefined,
            })
          }
          className="w-full"
        >
          <option value="">All projects</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </NativeSelect>
      </FilterField>

      {units.length > 0 ? (
        <FilterField label="Unit">
          <NativeSelect
            aria-label="Unit filter"
            value={selectedUnit ?? ''}
            onChange={(e) =>
              updateFilters({
                projectId: selectedProjectId,
                unit: e.target.value || undefined,
              })
            }
            className="w-full"
          >
            <option value="">All units</option>
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.label}
              </option>
            ))}
          </NativeSelect>
        </FilterField>
      ) : null}
    </ListFilterMenu>
  )

  const chipRow =
    activeChips.length > 0 ? (
      <ActiveFilterChips chips={activeChips} onClearAll={clearAll} />
    ) : undefined

  const kpis: DashboardKpiItem[] = [
    {
      key: 'deployment-frequency',
      label: 'Deploys per week',
      value:
        report.deploymentFrequency.value === null
          ? '—'
          : `${report.deploymentFrequency.value.toFixed(1)} / wk`,
      delta: scaledFigureDelta(
        report.deploymentFrequency,
        previousReport?.deploymentFrequency,
        100,
        'up-is-good'
      ),
      hint: figureHint(report.deploymentFrequency),
    },
    {
      key: 'lead-time',
      label: 'Lead time to production',
      value:
        report.leadTimeSeconds.value === null
          ? '—'
          : formatDurationSeconds(report.leadTimeSeconds.value),
      delta: scaledFigureDelta(
        report.leadTimeSeconds,
        previousReport?.leadTimeSeconds,
        1,
        'down-is-good'
      ),
      hint: figureHint(report.leadTimeSeconds),
    },
    {
      key: 'change-failure-rate',
      label: 'Change failure rate',
      value:
        report.changeFailureRate.value === null
          ? '—'
          : `${(report.changeFailureRate.value * 100).toFixed(1)}%`,
      valueTone:
        report.changeFailureRate.value !== null &&
        report.changeFailureRate.value > 0.15
          ? 'bad'
          : undefined,
      delta: scaledFigureDelta(
        report.changeFailureRate,
        previousReport?.changeFailureRate,
        10_000,
        'down-is-good'
      ),
      hint: figureHint(report.changeFailureRate),
    },
    {
      key: 'time-to-restore',
      label: 'Time to restore',
      value:
        report.timeToRestoreSeconds.value === null
          ? '—'
          : formatDurationSeconds(report.timeToRestoreSeconds.value),
      delta: scaledFigureDelta(
        report.timeToRestoreSeconds,
        previousReport?.timeToRestoreSeconds,
        1,
        'down-is-good'
      ),
      hint: figureHint(report.timeToRestoreSeconds),
    },
  ]

  const previousWeeks = previousReport?.weeklySeries ?? []
  const deploymentsTrend = buildTrendMetric({
    key: 'delivery-deployments',
    unit: 'count',
    granularity: 'week',
    period: report.period,
    comparisonPeriod: previousReport?.period ?? null,
    buckets: report.weeklySeries.map((point, index) => ({
      start: point.weekStart,
      end: point.weekStart + 7 * 86_400,
      value: point.deployments,
      previous: previousWeeks[index]?.deployments ?? null,
    })),
  })
  const failuresTrend = buildTrendMetric({
    key: 'delivery-failures',
    unit: 'count',
    granularity: 'week',
    period: report.period,
    comparisonPeriod: previousReport?.period ?? null,
    buckets: report.weeklySeries.map((point, index) => ({
      start: point.weekStart,
      end: point.weekStart + 7 * 86_400,
      value: point.failures,
      previous: previousWeeks[index]?.failures ?? null,
    })),
  })

  const weeksByDeploys = buildCountRankedMetric(
    'delivery-weeks-deployments',
    report.weeklySeries.map((point) => ({
      key: String(point.weekStart),
      label: `Week of ${formatShortWeek(point.weekStart)}`,
      value: point.deployments,
    })),
    { period: report.period }
  )
  const weeksByFailures = buildCountRankedMetric(
    'delivery-weeks-failures',
    report.weeklySeries.map((point) => ({
      key: String(point.weekStart),
      label: `Week of ${formatShortWeek(point.weekStart)}`,
      value: point.failures,
    })),
    { period: report.period }
  )
  const sampleCounts = buildCountRankedMetric(
    'delivery-metric-samples',
    [
      {
        key: 'deploys',
        label: 'Deploys per week',
        value: report.deploymentFrequency.sampleSize,
      },
      {
        key: 'lead-time',
        label: 'Lead time to production',
        value: report.leadTimeSeconds.sampleSize,
      },
      {
        key: 'failure-rate',
        label: 'Change failure rate',
        value: report.changeFailureRate.sampleSize,
      },
      {
        key: 'restore',
        label: 'Time to restore',
        value: report.timeToRestoreSeconds.sampleSize,
      },
    ],
    { period: report.period }
  )

  return (
    <div className="flex flex-col">
      {title ? (
        <ResourceToolbar
          title={title}
          description={description}
          controls={
            <>
              {filterMenu}
              {periodNav}
              {exportHref ? (
                <CsvExportLink
                  href={exportHref}
                  download="delivery-report.csv"
                />
              ) : null}
            </>
          }
          filters={chipRow}
        />
      ) : (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">{chipRow}</div>
          <div className="flex flex-wrap items-center gap-2">
            {filterMenu}
            {periodNav}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-5">
        {subnav}

        <DashboardKpiStrip items={kpis} label="Delivery metrics" />

        <Dashboard
          dashboard={DELIVERY_DASHBOARD}
          renderTile={(tile, size) => {
            if (tile.key === 'weekly-deployments') {
              return (
                <TabbedTrendTile
                  title="Weekly deployments"
                  size={size}
                  tabs={[
                    {
                      key: 'deployments',
                      label: 'Succeeded deploys',
                      result: deploymentsTrend,
                      emptyMessage: 'Not enough deployments yet',
                    },
                    {
                      key: 'failures',
                      label: 'Failed / regressed',
                      result: failuresTrend,
                      emptyMessage: 'Not enough deployments yet',
                    },
                  ]}
                />
              )
            }
            if (tile.key === 'delivery-weeks') {
              return (
                <TabbedRankedListTile
                  title="Weekly volume"
                  size={size}
                  tabs={[
                    {
                      key: 'deployments',
                      label: 'Succeeded deploys',
                      metricLabel: 'Deploys',
                      result: weeksByDeploys,
                      emptyMessage: 'No deployments recorded in this period.',
                    },
                    {
                      key: 'failures',
                      label: 'Failed / regressed',
                      metricLabel: 'Failures',
                      result: weeksByFailures,
                      emptyMessage: 'No failed deployments in this period.',
                    },
                  ]}
                />
              )
            }
            return (
              <TabbedRankedListTile
                title="Metric samples"
                size={size}
                tabs={[
                  {
                    key: 'samples',
                    label: 'Metric samples',
                    metricLabel: 'Samples',
                    result: sampleCounts,
                    emptyMessage: 'No samples recorded in this period.',
                  },
                ]}
              />
            )
          }}
        />
      </div>
    </div>
  )
}

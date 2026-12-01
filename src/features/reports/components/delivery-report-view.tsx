'use client'

import type { ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/components/chart'
import type {
  DeliveryMetricFigure,
  DeliveryReport,
} from '@/features/reports/types'
import { Card, CardContent } from '@/design-system/data/card'
import { ResourceToolbar } from '@/design-system/data/resource-toolbar'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { CsvExportLink } from './csv-export-link.js'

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
  projects: DeliveryFilterProjectOption[]
  units: DeliveryFilterUnitOption[]
  selectedProjectId?: string
  selectedUnit?: string
  /** When set, renders the single page `ResourceToolbar` with Filter + Export. */
  title?: string
  description?: string
  exportHref?: string
  subnav?: ReactNode
}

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

// TODO(guidance): Weekly series chart labels have no copy in guidance/ui-copy.md.
const chartConfig: ChartConfig = {
  deployments: {
    label: 'Succeeded deploys',
    color: 'var(--info)',
  },
  failures: {
    label: 'Failed / regressed',
    color: 'var(--bad)',
  },
}

function MetricCard({
  label,
  figure,
  formatValue,
}: {
  label: string
  figure: DeliveryMetricFigure
  formatValue: (value: number) => string
}) {
  return (
    <Card>
      <CardContent>
        <dt className="text-fg-muted text-caption font-medium tracking-wide uppercase">
          {label}
        </dt>
        <dd className="text-fg mt-2 text-[22px] leading-none font-medium tabular-nums">
          {figure.value === null ? '—' : formatValue(figure.value)}
        </dd>
        <p className="text-fg-muted mt-2 text-xs">
          {figure.value === null
            ? (figure.reason ?? 'Not enough deployments yet')
            : // TODO(guidance): Sample count caption has no copy in guidance/ui-copy.md.
              `Based on ${figure.sampleSize} samples`}
        </p>
      </CardContent>
    </Card>
  )
}

export function DeliveryReportView({
  report,
  projects,
  units,
  selectedProjectId,
  selectedUnit,
  title,
  description,
  exportHref,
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

  const chartData = report.weeklySeries.map((point) => ({
    week: formatShortWeek(point.weekStart),
    deployments: point.deployments,
    failures: point.failures,
  }))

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

  return (
    <div className="flex flex-col">
      {title ? (
        <ResourceToolbar
          title={title}
          description={description}
          controls={
            <>
              {filterMenu}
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
          {filterMenu}
        </div>
      )}

      <div className="flex flex-col gap-5">
        {subnav}

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Deploys per week"
          figure={report.deploymentFrequency}
          formatValue={(value) => `${value.toFixed(1)} / wk`}
        />
        <MetricCard
          label="Lead time to production"
          figure={report.leadTimeSeconds}
          formatValue={formatDurationSeconds}
        />
        <MetricCard
          label="Change failure rate"
          figure={report.changeFailureRate}
          formatValue={(value) => `${(value * 100).toFixed(1)}%`}
        />
        <MetricCard
          label="Time to restore"
          figure={report.timeToRestoreSeconds}
          formatValue={formatDurationSeconds}
        />
      </dl>

      <Card>
        <CardContent>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            {/* TODO(guidance): Weekly deployments chart heading has no copy in guidance/ui-copy.md. */}
            <h3 className="text-fg text-small font-medium">
              Weekly deployments
            </h3>
          </div>
          {chartData.length === 0 ? (
            <p className="text-fg-muted text-small">
              Not enough deployments yet
            </p>
          ) : (
            <ChartContainer config={chartConfig} className="h-64 w-full">
              <BarChart data={chartData} accessibilityLayer>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="week"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar
                  dataKey="deployments"
                  fill="var(--color-deployments)"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="failures"
                  fill="var(--color-failures)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>
      </div>
    </div>
  )
}

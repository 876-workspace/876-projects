import Link from 'next/link'
import type { ReactNode } from 'react'
import type { AiDeliveryUsageRow } from '@876/projects'

import type { AiDeliveryReportQuery, AiDeliveryExport } from '@/types/reporting'
import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { aiDeliveryExportHref } from '../report-query.js'
import { projects } from '@/lib/clients/projects'
import {
  buildCountRankedMetric,
  computeDelta,
  previousPeriodOf,
} from '../dashboard-metrics'
import {
  DashboardKpiStrip,
  type DashboardKpiItem,
} from './dashboard-kpi-strip'
import { TabbedRankedListTile } from './tabbed-ranked-list-tile'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Callout } from '@/design-system/data/callout'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

function Section({
  title,
  children,
  report,
  period,
}: {
  title: string
  children: ReactNode
  report: AiDeliveryExport
  period: AiDeliveryReportQuery
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {title}
        </CardTitle>
        <CardAction>
          <CsvExportLink
            href={aiDeliveryExportHref(report, period)}
            download={`ai-delivery-${report.replace('/', '-')}.csv`}
            label={`Export ${title.toLowerCase()} CSV`}
          />
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">{children}</CardContent>
    </Card>
  )
}

function MetricTable({ totals }: { totals: Record<string, number> }) {
  const entries = Object.entries(totals)
  if (entries.length === 0)
    return <p className="text-fg-muted text-small px-card">No activity</p>

  return (
    <Table>
      <TableCaption className="sr-only">Totals</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Metric</TableHead>
          <TableHead className="text-right">Value</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {entries.map(([metric, count]) => (
          <TableRow key={metric}>
            <TableCell className="text-fg capitalize">
              {metric.replace(/([a-z])([A-Z])/g, '$1 $2')}
            </TableCell>
            <TableCell className="text-right tabular-nums">{count}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export async function AiDeliveryOverviewData({
  orgId,
  period,
}: {
  orgId: string
  period: AiDeliveryReportQuery
}) {
  const prev = previousPeriodOf(period)
  const [overview, previousOverview] = await Promise.all([
    projects.reports.aiDelivery.overview(orgId, period),
    prev
      ? projects.reports.aiDelivery.overview(orgId, {
          ...period,
          from: prev.from,
          to: prev.to,
        })
      : Promise.resolve(null),
  ])

  const totals = overview.error ? null : overview.data.totals
  const prevTotals =
    previousOverview && !previousOverview.error
      ? previousOverview.data.totals
      : null

  const kpis: DashboardKpiItem[] = totals
    ? [
        ...(totals.runs !== undefined
          ? [
              {
                key: 'runs',
                label: 'Runs',
                value: totals.runs,
                delta: computeDelta(
                  totals.runs,
                  prevTotals?.runs,
                  'up-is-good'
                ),
              },
            ]
          : []),
        ...(totals.executions !== undefined
          ? [
              {
                key: 'executions',
                label: 'Executions',
                value: totals.executions,
                delta: computeDelta(
                  totals.executions,
                  prevTotals?.executions,
                  'up-is-good'
                ),
              },
            ]
          : []),
        ...(totals.completedExecutions !== undefined
          ? [
              {
                key: 'completed',
                label: 'Completed',
                value: totals.completedExecutions,
                delta: computeDelta(
                  totals.completedExecutions,
                  prevTotals?.completedExecutions,
                  'up-is-good'
                ),
              },
            ]
          : []),
        ...(totals.failedExecutions !== undefined
          ? [
              {
                key: 'failed',
                label: 'Failed',
                value: totals.failedExecutions,
                valueTone:
                  totals.failedExecutions > 0 ? ('bad' as const) : undefined,
                delta: computeDelta(
                  totals.failedExecutions,
                  prevTotals?.failedExecutions,
                  'down-is-good'
                ),
              },
            ]
          : []),
        ...(totals.finalReports !== undefined
          ? [
              {
                key: 'final-reports',
                label: 'Final reports',
                value: totals.finalReports,
                delta: computeDelta(
                  totals.finalReports,
                  prevTotals?.finalReports,
                  'up-is-good'
                ),
              },
            ]
          : []),
      ]
    : []

  return (
    <div className="flex flex-col gap-4">
      {kpis.length > 0 ? (
        <DashboardKpiStrip items={kpis} label="AI runs overview metrics" />
      ) : null}
      <Section title="Overview" report="overview" period={period}>
        {overview.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="The AI runs overview could not be loaded"
          >
            {overview.error.message}
          </Callout>
        ) : (
          <MetricTable totals={overview.data.totals} />
        )}
      </Section>
    </div>
  )
}

export async function AiDeliveryUsageData({
  orgId,
  period,
  dimension,
}: {
  orgId: string
  period: AiDeliveryReportQuery
  dimension: 'model' | 'provider' | 'harness' | 'route'
}) {
  const result = await projects.reports.aiDelivery.usage[dimension](
    orgId,
    period
  )
  const rows = result.error ? [] : result.data.rows
  const rankedByExecutions = buildCountRankedMetric(
    `ai-usage-${dimension}-executions`,
    rows.map((row) => ({
      key: row.key,
      label: row.label,
      value: row.executions,
    })),
    { period }
  )
  const rankedByRuns = buildCountRankedMetric(
    `ai-usage-${dimension}-runs`,
    rows.map((row) => ({
      key: row.key,
      label: row.label,
      value: row.distinctRuns,
    })),
    { period }
  )
  const rankedByCompleted = buildCountRankedMetric(
    `ai-usage-${dimension}-completed`,
    rows.map((row) => ({
      key: row.key,
      label: row.label,
      value: row.completed,
    })),
    { period }
  )

  return (
    <div className="flex flex-col gap-4">
      {rows.length > 0 ? (
        <TabbedRankedListTile
          title={`Top ${dimension}s`}
          size="half"
          tabs={[
            {
              key: 'executions',
              label: `Executions by ${dimension}`,
              metricLabel: 'Executions',
              result: rankedByExecutions,
              emptyMessage: `No ${dimension} executions.`,
            },
            {
              key: 'runs',
              label: `Runs by ${dimension}`,
              metricLabel: 'Runs',
              result: rankedByRuns,
              emptyMessage: `No ${dimension} runs.`,
            },
            {
              key: 'completed',
              label: 'Completed',
              metricLabel: 'Completed',
              result: rankedByCompleted,
              emptyMessage: `No completed ${dimension} executions.`,
            },
          ]}
        />
      ) : null}
      <Section
        title={`Usage by ${dimension}`}
        report={`usage/${dimension}`}
        period={period}
      >
        {result.error ? (
          <Callout
            tone="negative"
            role="alert"
            label={`${dimension[0].toUpperCase()}${dimension.slice(1)} usage could not be loaded`}
          >
            {result.error.message}
          </Callout>
        ) : (
          <UsageTable
            rows={result.data.rows}
            dimension={dimension}
            projectId={period.projectId}
          />
        )}
      </Section>
    </div>
  )
}

export async function AiDeliveryOrchestrationData({
  orgId,
  period,
}: {
  orgId: string
  period: AiDeliveryReportQuery
}) {
  const orchestration = await projects.reports.aiDelivery.orchestration(
    orgId,
    period
  )
  const modelsMetric =
    !orchestration.error && orchestration.data.models.length > 0
      ? buildCountRankedMetric(
          'ai-orchestrator-models',
          orchestration.data.models.map((row) => ({
            key: row.key,
            label: row.label,
            value: row.executions,
          })),
          { period }
        )
      : null
  const harnessesMetric =
    !orchestration.error && orchestration.data.harnesses.length > 0
      ? buildCountRankedMetric(
          'ai-orchestrator-harnesses',
          orchestration.data.harnesses.map((row) => ({
            key: row.key,
            label: row.label,
            value: row.executions,
          })),
          { period }
        )
      : null

  return (
    <div className="flex flex-col gap-4">
      {modelsMetric || harnessesMetric ? (
        <TabbedRankedListTile
          title="Orchestrators by agent and model"
          size="half"
          tabs={[
            ...(modelsMetric
              ? [
                  {
                    key: 'models',
                    label: 'Orchestrator models',
                    metricLabel: 'Executions',
                    result: modelsMetric,
                  },
                ]
              : []),
            ...(harnessesMetric
              ? [
                  {
                    key: 'harnesses',
                    label: 'Orchestrator harnesses',
                    metricLabel: 'Executions',
                    result: harnessesMetric,
                  },
                ]
              : []),
          ]}
        />
      ) : null}
      <Section title="Orchestration" report="orchestration" period={period}>
        {orchestration.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Orchestration could not be loaded"
          >
            {orchestration.error.message}
          </Callout>
        ) : (
          <div className="flex flex-col gap-4">
            <MetricTable totals={orchestration.data.totals} />
            <h3 className="text-fg text-small px-card font-medium">
              Orchestrator models
            </h3>
            <UsageTable
              rows={orchestration.data.models}
              dimension="model"
              role="orchestrator"
              projectId={period.projectId}
            />
            <h3 className="text-fg text-small px-card font-medium">
              Orchestrator harnesses
            </h3>
            <UsageTable
              rows={orchestration.data.harnesses}
              dimension="harness"
              role="orchestrator"
              projectId={period.projectId}
            />
          </div>
        )}
      </Section>
    </div>
  )
}

const RETRY_COLUMNS = [
  { key: 'model', header: 'Model' },
  { key: 'harness', header: 'Harness' },
  { key: 'executions', header: 'Executions', className: 'text-right' },
  { key: 'retries', header: 'Retries', className: 'text-right' },
  { key: 'quota', header: 'Quota exhausted', className: 'text-right' },
  { key: 'failed', header: 'Failed', className: 'text-right' },
  { key: 'killed', header: 'Killed', className: 'text-right' },
]

export async function AiDeliveryRetriesData({
  orgId,
  period,
}: {
  orgId: string
  period: AiDeliveryReportQuery
}) {
  const retries = await projects.reports.aiDelivery.retries(orgId, period)
  return (
    <Section title="Retries" report="retries" period={period}>
      {retries.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Retries could not be loaded"
        >
          {retries.error.message}
        </Callout>
      ) : retries.data.rows.length === 0 ? (
        <p className="text-fg-muted text-small px-card">No retries</p>
      ) : (
        <Table>
          <TableCaption className="sr-only">Retries by model</TableCaption>
          <TableHeader>
            <TableRow>
              {RETRY_COLUMNS.map((column) => (
                <TableHead key={column.key} className={column.className}>
                  {column.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {retries.data.rows.map((row, index) => (
              <TableRow
                key={`${row.modelKey ?? 'unknown'}-${row.harnessKey ?? 'unknown'}-${index}`}
              >
                <TableCell className="text-fg">
                  {row.modelKey ?? 'Unknown'}
                </TableCell>
                <TableCell className="text-fg">
                  {row.harnessKey ?? 'Unknown'}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.executions}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.retryExecutions}
                </TableCell>
                {[row.quotaExhausted, row.failed, row.killed].map(
                  (count, cellIndex) => (
                    <TableCell
                      key={cellIndex}
                      className="text-right tabular-nums"
                    >
                      {count}
                    </TableCell>
                  )
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Section>
  )
}

export async function AiDeliveryResultsData({
  orgId,
  period,
}: {
  orgId: string
  period: AiDeliveryReportQuery
}) {
  const results = await projects.reports.aiDelivery.results(orgId, period)
  const plural = 'Results'
  return (
    <Section title={plural} report="results" period={period}>
      {results.error ? (
        <Callout
          tone="negative"
          role="alert"
          label={`${plural} could not be loaded`}
        >
          {results.error.message}
        </Callout>
      ) : results.data.executions.length === 0 &&
        results.data.reports.length === 0 ? (
        <p className="text-fg-muted text-small px-card">
          No {plural.toLowerCase()}
        </p>
      ) : (
        <div className="px-card flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <h3 className="text-fg text-small font-medium">
              Executions by status{' '}
              <span className="text-fg-muted font-normal tabular-nums">
                {results.data.executions.reduce(
                  (sum, row) => sum + row.count,
                  0
                )}
              </span>
            </h3>
            <ul className="text-small flex flex-col gap-1">
              {results.data.executions.map((row, index) => (
                <li
                  key={`execution-${row.status ?? 'unknown'}-${row.role}-${index}`}
                  className="text-fg flex flex-wrap gap-x-2"
                >
                  <span>{row.role}</span>
                  <span className="text-fg-muted">
                    {row.modelKey ?? 'Unknown model'} ·{' '}
                    {row.harnessKey ?? 'Unknown harness'} ·{' '}
                    {row.routeKey ?? 'Unknown route'}
                  </span>
                  <span className="text-fg-muted">
                    · {row.status ?? 'unknown status'}
                  </span>
                  <span className="tabular-nums">{row.count}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col gap-1.5">
            <h3 className="text-fg text-small font-medium">
              Reports by {'Result'.toLowerCase()}{' '}
              <span className="text-fg-muted font-normal tabular-nums">
                {results.data.reports.reduce((sum, row) => sum + row.count, 0)}
              </span>
            </h3>
            <ul className="text-small flex flex-col gap-1">
              {results.data.reports.map((row, index) => (
                <li
                  key={`report-${row.result ?? 'unknown'}-${row.role}-${index}`}
                  className="text-fg flex flex-wrap gap-x-2"
                >
                  <span>{row.role}</span>
                  <span className="text-fg-muted">
                    {row.modelKey ?? 'Unknown model'} ·{' '}
                    {row.harnessKey ?? 'Unknown harness'} ·{' '}
                    {row.routeKey ?? 'Unknown route'}
                  </span>
                  <span className="text-fg-muted">
                    · {row.result ?? `no ${'Result'.toLowerCase()} yet`}
                  </span>
                  <span className="tabular-nums">{row.count}</span>
                  <span>{row.accepted ? 'Accepted' : 'Not accepted'}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Section>
  )
}

const USAGE_COLUMNS = [
  'Attribution',
  'Executions',
  'Orchestrators',
  'Implementers',
  'Reviewers',
  'Researchers',
  'Verifiers',
  'Completed',
  'Failed',
  'Final reports',
  'Average duration (ms)',
  'Runs',
  'Issues',
].map((header, index) => ({
  key: `${index}-${header}`,
  header,
  className: index === 0 ? undefined : 'text-right',
}))

function UsageTable({
  rows,
  dimension,
  role,
  projectId,
}: {
  rows: AiDeliveryUsageRow[]
  dimension: 'model' | 'provider' | 'harness' | 'route'
  role?: 'orchestrator'
  projectId?: string
}) {
  if (rows.length === 0)
    return (
      <p className="text-fg-muted text-small px-card">No {dimension} usage</p>
    )

  return (
    <div className="min-w-0">
      <Table>
        <TableCaption className="sr-only">
          {`Usage by ${dimension}`}
        </TableCaption>
        <TableHeader>
          <TableRow>
            {USAGE_COLUMNS.map((column) => (
              <TableHead key={column.key} className={column.className}>
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const params = new URLSearchParams()
            if (row.key !== 'unknown')
              params.set(
                dimension === 'provider'
                  ? 'modelProviderKey'
                  : `${dimension}Key`,
                row.key
              )
            if (role) params.set('role', role)
            if (projectId) params.set('projectId', projectId)

            return (
              <TableRow key={row.key}>
                <TableCell className="text-fg">
                  {row.key !== 'unknown' ? (
                    <Link
                      href={`/reports/runs?${params}`}
                      className={linkClass}
                    >
                      {row.label}
                    </Link>
                  ) : (
                    row.label
                  )}
                </TableCell>
                {[
                  row.executions,
                  row.orchestrator,
                  row.implementer,
                  row.reviewer,
                  row.researcher,
                  row.verifier,
                  row.completed,
                  row.failed,
                  row.finalReports,
                  row.averageDurationMs === null
                    ? '—'
                    : Math.round(row.averageDurationMs),
                  row.distinctRuns,
                  row.distinctIssues,
                ].map((value, index) => (
                  <TableCell key={index} className="text-right tabular-nums">
                    {value}
                  </TableCell>
                ))}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      <p className="text-fg-muted text-caption px-card mt-2">
        Report links show submission history across all dates; execution counts
        use the selected creation period.
      </p>
    </div>
  )
}

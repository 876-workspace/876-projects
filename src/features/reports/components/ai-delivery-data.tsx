import Link from 'next/link'
import type { ReactNode } from 'react'
import type { AiDeliveryUsageRow } from '@876/projects'

import type {
  AiDeliveryBreakdown,
  AiDeliveryExport,
  AiDeliveryReportQuery,
} from '@/types/reporting'
import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { aiDeliveryExportHref } from '../report-query.js'
import {
  aiReportQueries,
  type AiUsageReportKeyDimension,
} from '../ai-report-queries.js'
import {
  AI_DELIVERY_BREAKDOWNS,
  buildAiDeliveryHref,
  buildDrillBreadcrumbs,
  drillDownRowState,
  formatUsageDuration,
  formatUsageRowCost,
  resolveInitialBreakdown,
  splitModelEffort,
  switchBreakdownState,
  totalRowTokens,
  type AiDeliveryDrillState,
  type DrillBreadcrumbNames,
} from '../ai-delivery-drilldown.js'
import {
  overviewTotals,
  toOrchestration,
  toResultRows,
  toRetryRows,
  toUsageRow,
} from '../ai-report-rows.js'
import { projects } from '@/lib/clients/projects'
import { ModelName } from '@/ai/catalog/model-name'
import {
  costBasisLabel,
  formatCacheHitRate,
  formatUsd,
  summarizeUsageTotals,
} from '@/features/delivery/components/timeline/timeline-model'
import {
  buildCountRankedMetric,
  computeDelta,
  formatCompactTokens,
  previousPeriodOf,
  toUsageSummaryRange,
} from '../dashboard-metrics'
import { DashboardKpiStrip, type DashboardKpiItem } from './dashboard-kpi-strip'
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
import { cn } from '@/lib/utils'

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
    projects.reports.run(orgId, aiReportQueries.overview(period)),
    prev
      ? projects.reports.run(
          orgId,
          aiReportQueries.overview({ ...period, ...prev })
        )
      : Promise.resolve(null),
  ])

  const totals = overview.error ? null : overviewTotals(overview.data)
  const prevTotals =
    previousOverview && !previousOverview.error
      ? overviewTotals(previousOverview.data)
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
          <MetricTable totals={overviewTotals(overview.data)} />
        )}
      </Section>
    </div>
  )
}

export async function AiDeliveryHeadlineData({
  orgId,
  period,
}: {
  orgId: string
  period: AiDeliveryReportQuery
}) {
  const usageRange = toUsageSummaryRange(period)
  const [overview, models, usageSummary] = await Promise.all([
    projects.reports.run(orgId, aiReportQueries.overview(period)),
    projects.reports.runAll(orgId, aiReportQueries.usage('model', period)),
    projects.delivery?.usage?.summary
      ? projects.delivery.usage.summary(orgId, {
          ...usageRange,
          groupBy: 'model',
          ...(period.projectId ? { projectId: period.projectId } : {}),
        })
      : Promise.resolve({ data: null, error: null }),
  ])

  const totals = overview.error ? null : overviewTotals(overview.data)
  const modelRows = models.error ? [] : models.data.rows.map(toUsageRow)
  const modelsUsed = modelRows.filter((row) => row.key !== 'unknown').length
  const executionCount =
    totals?.executions ??
    modelRows.reduce((sum, row) => sum + row.executions, 0)

  const summary = summarizeUsageTotals(
    usageSummary && !usageSummary.error ? usageSummary.data : null
  )
  const isUnknownCost =
    summary.costBasis === 'unknown' || summary.totalCostUsd === null
  const costValue = isUnknownCost
    ? 'Unknown'
    : formatUsd(summary.totalCostUsd!, summary.costCurrency)
  const costHintParts: string[] = []
  if (!isUnknownCost) costHintParts.push(costBasisLabel(summary.costBasis))
  if (summary.unpricedObservations > 0) {
    costHintParts.push(`excludes ${summary.unpricedObservations} unpriced`)
  }
  const cacheHitLabel = formatCacheHitRate(summary.cacheHitRate) ?? '—'
  const cacheSavingsHint =
    summary.cacheSavings !== null && summary.cacheSavings > 0
      ? `Saved ${formatUsd(summary.cacheSavings, summary.costCurrency)}`
      : undefined

  const items: DashboardKpiItem[] = [
    {
      key: 'executions',
      label: 'Executions',
      value: executionCount,
    },
    {
      key: 'models-used',
      label: 'Models used',
      value: modelsUsed,
    },
    {
      key: 'api-equivalent-cost',
      label: 'API-equivalent cost',
      value: costValue,
      hint: costHintParts.length > 0 ? costHintParts.join(' · ') : undefined,
    },
    {
      key: 'cache-hit-rate',
      label: 'Cache hit rate',
      value: cacheHitLabel,
      hint: cacheSavingsHint,
    },
  ]

  return (
    <DashboardKpiStrip items={items} label="AI delivery headline metrics" />
  )
}

export async function AiDeliveryBreakdownData({
  orgId,
  period,
  breakdown,
}: {
  orgId: string
  period: AiDeliveryReportQuery
  breakdown?: AiDeliveryBreakdown
}) {
  const catalog = projects.delivery?.catalog
  const [familyDetail, developerDetail, modelDetail] = await Promise.all([
    period.family && catalog?.family
      ? catalog.family(orgId, period.family).catch(() => ({ data: null, error: null }))
      : Promise.resolve({ data: null, error: null }),
    period.developer && catalog?.developer
      ? catalog.developer(orgId, period.developer).catch(() => ({ data: null, error: null }))
      : Promise.resolve({ data: null, error: null }),
    period.model && catalog?.model
      ? catalog.model(orgId, period.model).catch(() => ({ data: null, error: null }))
      : Promise.resolve({ data: null, error: null }),
  ])

  const familyHasChildren =
    familyDetail && !familyDetail.error && familyDetail.data
      ? familyDetail.data.children.length > 0
      : undefined

  const inferredDeveloper =
    period.developer ??
    (familyDetail && !familyDetail.error && familyDetail.data
      ? (familyDetail.data.family.developerOrgKey ?? undefined)
      : undefined)

  const effectiveBreakdown = resolveInitialBreakdown(
    breakdown,
    {
      developer: inferredDeveloper,
      family: period.family,
      model: period.model,
    },
    familyHasChildren
  )

  const state: AiDeliveryDrillState = {
    breakdown: effectiveBreakdown,
    ...(inferredDeveloper ? { developer: inferredDeveloper } : {}),
    ...(period.family ? { family: period.family } : {}),
    ...(period.model ? { model: period.model } : {}),
    ...(period.effort ? { effort: period.effort } : {}),
  }

  const reportDimension: AiUsageReportKeyDimension =
    effectiveBreakdown === 'family' && !period.family
      ? 'family-root'
      : effectiveBreakdown

  const queryPeriod: AiDeliveryReportQuery = {
    from: period.from,
    to: period.to,
    ...(period.projectId ? { projectId: period.projectId } : {}),
    ...(state.developer ? { developer: state.developer } : {}),
    ...(state.family ? { family: state.family } : {}),
    ...(state.model ? { model: state.model } : {}),
    ...(state.effort ? { effort: state.effort } : {}),
  }

  const [result, familiesList] = await Promise.all([
    projects.reports.runAll(
      orgId,
      aiReportQueries.usage(reportDimension, queryPeriod)
    ),
    effectiveBreakdown === 'family' && catalog?.families
      ? catalog
          .families(
            orgId,
            state.developer ? { developer: state.developer } : undefined
          )
          .catch(() => ({ data: null, error: null }))
      : Promise.resolve({ data: null, error: null }),
  ])

  const familyChildCounts = new Map<string, number>()
  if (familiesList && !familiesList.error && familiesList.data) {
    for (const fam of familiesList.data.data) {
      familyChildCounts.set(fam.key, fam.childCount)
    }
  }
  if (familyDetail && !familyDetail.error && familyDetail.data) {
    for (const child of familyDetail.data.children) {
      familyChildCounts.set(child.key, child.childCount)
    }
  }

  const names: DrillBreadcrumbNames = {
    developerName:
      developerDetail && !developerDetail.error && developerDetail.data
        ? developerDetail.data.developer.name
        : null,
    familyPath:
      familyDetail && !familyDetail.error && familyDetail.data
        ? familyDetail.data.path.map((node, index, path) => ({
            key: node.key,
            name: node.name,
            hasChildren:
              index < path.length - 1
                ? true
                : familyDetail.data!.children.length > 0,
          }))
        : undefined,
    modelName:
      modelDetail && !modelDetail.error && modelDetail.data
        ? modelDetail.data.name
        : null,
  }

  const breadcrumbs = buildDrillBreadcrumbs(period, state, names)
  const rows = result.error ? [] : result.data.rows.map(toUsageRow)
  const activeMeta =
    AI_DELIVERY_BREAKDOWNS.find((item) => item.key === effectiveBreakdown) ??
    AI_DELIVERY_BREAKDOWNS[0]!

  return (
    <Card>
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          Usage by {activeMeta.label.toLowerCase()}
        </CardTitle>
        <CardAction>
          <CsvExportLink
            href={aiDeliveryExportHref(`usage/${reportDimension}`, queryPeriod)}
            download={`ai-delivery-usage-${reportDimension}.csv`}
            label={`Export usage by ${activeMeta.label.toLowerCase()} CSV`}
          />
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">
        <div className="px-card flex flex-col gap-3 pb-3">
          <nav
            aria-label="Breakdown selector"
            className="flex flex-wrap gap-1.5"
          >
            {AI_DELIVERY_BREAKDOWNS.map((option) => {
              const active = option.key === effectiveBreakdown
              const href = buildAiDeliveryHref(
                period,
                switchBreakdownState(state, option.key)
              )
              return (
                <Link
                  key={option.key}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'focus-visible:outline-info rounded-control border px-2.5 py-1 text-caption font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
                    active
                      ? 'bg-filled text-fg border-line-strong'
                      : 'border-line text-fg-muted hover:text-fg hover:bg-hover'
                  )}
                >
                  {option.label}
                </Link>
              )
            })}
          </nav>

          <nav
            aria-label="AI breakdown breadcrumb"
            className="text-small flex flex-wrap items-center gap-1.5"
          >
            {breadcrumbs.map((crumb, index) => (
              <span key={crumb.key} className="inline-flex items-center gap-1.5">
                {index > 0 ? (
                  <span aria-hidden="true" className="text-fg-muted">
                    ›
                  </span>
                ) : null}
                {crumb.href ? (
                  <Link href={crumb.href} className={linkClass}>
                    {crumb.label}
                  </Link>
                ) : (
                  <span aria-current="page" className="text-fg font-medium">
                    {crumb.label}
                  </span>
                )}
              </span>
            ))}
          </nav>
        </div>

        {result.error ? (
          <Callout
            tone="negative"
            role="alert"
            label={`${activeMeta.label} usage could not be loaded`}
          >
            {result.error.message}
          </Callout>
        ) : (
          <UsageTable
            rows={rows}
            dimension={effectiveBreakdown}
            period={period}
            drillState={state}
            familyChildCounts={familyChildCounts}
            projectId={period.projectId}
          />
        )}
      </CardContent>
    </Card>
  )
}

export async function AiDeliveryUsageData({
  orgId,
  period,
  dimension,
}: {
  orgId: string
  period: AiDeliveryReportQuery
  dimension: AiUsageReportKeyDimension
}) {
  const result = await projects.reports.runAll(
    orgId,
    aiReportQueries.usage(dimension, period)
  )
  const rows = result.error ? [] : result.data.rows.map(toUsageRow)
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
            rows={rows}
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
  const result = await projects.reports.runAll(
    orgId,
    aiReportQueries.orchestration(period)
  )
  const orchestration = result.error
    ? { error: result.error, data: null }
    : { error: null, data: toOrchestration(result.data) }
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
  { key: 'issue', header: 'Issue' },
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
  const retries = await projects.reports.runAll(
    orgId,
    aiReportQueries.retries(period)
  )
  const rows = retries.error ? [] : toRetryRows(retries.data)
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
      ) : rows.length === 0 ? (
        <p className="text-fg-muted text-small px-card">No retries</p>
      ) : (
        <Table>
          <TableCaption className="sr-only">Retried Issues</TableCaption>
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
            {rows.map((row) => (
              <TableRow key={row.issueId}>
                <TableCell className="text-fg">
                  <Link
                    href={`/issues/${row.identifier}`}
                    className={linkClass}
                  >
                    {row.identifier}
                  </Link>{' '}
                  {row.title}
                </TableCell>
                {[
                  row.executions,
                  row.retries,
                  row.quotaExhausted,
                  row.failed,
                  row.killed,
                ].map((count, cellIndex) => (
                  <TableCell
                    key={cellIndex}
                    className="text-right tabular-nums"
                  >
                    {count}
                  </TableCell>
                ))}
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
  const [executionResults, reportResults] = await Promise.all([
    projects.reports.runAll(orgId, aiReportQueries.executionResults(period)),
    projects.reports.runAll(orgId, aiReportQueries.reportResults(period)),
  ])
  const error = executionResults.error ?? reportResults.error
  const executions = executionResults.error
    ? []
    : toResultRows(executionResults.data)
  const reports = reportResults.error ? [] : toResultRows(reportResults.data)
  const plural = 'Results'
  return (
    <Section title={plural} report="results" period={period}>
      {error ? (
        <Callout
          tone="negative"
          role="alert"
          label={`${plural} could not be loaded`}
        >
          {error.message}
        </Callout>
      ) : executions.length === 0 && reports.length === 0 ? (
        <p className="text-fg-muted text-small px-card">
          No {plural.toLowerCase()}
        </p>
      ) : (
        <div className="px-card flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <h3 className="text-fg text-small font-medium">
              Executions by status{' '}
              <span className="text-fg-muted font-normal tabular-nums">
                {executions.reduce((sum, row) => sum + row.count, 0)}
              </span>
            </h3>
            <ul className="text-small flex flex-col gap-1">
              {executions.map((row, index) => (
                <li
                  key={`execution-${row.outcome ?? 'unknown'}-${row.role}-${index}`}
                  className="text-fg flex flex-wrap gap-x-2"
                >
                  <span>{row.role}</span>
                  <span className="text-fg-muted inline-flex flex-wrap items-center gap-1">
                    <ModelName
                      modelKey={row.modelKey}
                      rawModelIdentifier={row.modelKey}
                      showEffort={false}
                      size={14}
                    />
                    <span>
                      · {row.harnessKey ?? 'Unknown harness'} ·{' '}
                      {row.routeKey ?? 'Unknown route'}
                    </span>
                  </span>
                  <span className="text-fg-muted">
                    · {row.outcome ?? 'unknown status'}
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
                {reports.reduce((sum, row) => sum + row.count, 0)}
              </span>
            </h3>
            <ul className="text-small flex flex-col gap-1">
              {reports.map((row, index) => (
                <li
                  key={`report-${row.outcome ?? 'unknown'}-${row.role}-${index}`}
                  className="text-fg flex flex-wrap gap-x-2"
                >
                  <span>{row.role}</span>
                  <span className="text-fg-muted inline-flex flex-wrap items-center gap-1">
                    <ModelName
                      modelKey={row.modelKey}
                      rawModelIdentifier={row.modelKey}
                      showEffort={false}
                      size={14}
                    />
                    <span>
                      · {row.harnessKey ?? 'Unknown harness'} ·{' '}
                      {row.routeKey ?? 'Unknown route'}
                    </span>
                  </span>
                  <span className="text-fg-muted">
                    · {row.outcome ?? `no ${'Result'.toLowerCase()} yet`}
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

const USAGE_METRIC_COLUMNS = [
  { key: 'executions', header: 'Executions' },
  { key: 'completed', header: 'Completed' },
  { key: 'failed', header: 'Failed' },
  { key: 'issues', header: 'Issues' },
  { key: 'tokens', header: 'Tokens' },
  { key: 'cost', header: 'Cost' },
  { key: 'avg-duration', header: 'Avg duration' },
] as const

const DIMENSION_HEADERS: Record<AiUsageReportKeyDimension, string> = {
  developer: 'Developer',
  family: 'Family',
  'family-root': 'Family',
  model: 'Model',
  effort: 'Effort',
  'model-effort': 'Model and effort',
  harness: 'Harness',
  provider: 'Provider',
  route: 'Route',
}

function UsageTable({
  rows,
  dimension,
  role,
  projectId,
  period,
  drillState,
  familyChildCounts,
}: {
  rows: AiDeliveryUsageRow[]
  dimension: AiUsageReportKeyDimension
  role?: 'orchestrator'
  projectId?: string
  period?: Pick<AiDeliveryReportQuery, 'from' | 'to' | 'projectId'>
  drillState?: AiDeliveryDrillState
  familyChildCounts?: ReadonlyMap<string, number>
}) {
  if (rows.length === 0)
    return (
      <p className="text-fg-muted text-small px-card">No {dimension} usage</p>
    )

  const attributionHeader = DIMENSION_HEADERS[dimension] ?? 'Attribution'

  return (
    <div className="min-w-0">
      <Table data-phone="table" className="w-full">
        <TableCaption className="sr-only">
          {`Usage by ${dimension}`}
        </TableCaption>
        <TableHeader className="hidden md:table-header-group">
          <TableRow>
            <TableHead>{attributionHeader}</TableHead>
            {USAGE_METRIC_COLUMNS.map((column) => (
              <TableHead key={column.key} className="text-right">
                {column.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="divide-divider block divide-y md:table-row-group">
          {rows.map((row) => {
            const params = new URLSearchParams()
            if (row.key !== 'unknown') {
              const paramKey =
                dimension === 'provider'
                  ? 'modelProviderKey'
                  : dimension === 'developer'
                    ? 'modelDeveloperOrgKey'
                    : dimension === 'family' || dimension === 'family-root'
                      ? 'modelFamily'
                      : `${dimension}Key`
              params.set(paramKey, row.key)
            }
            if (role) params.set('role', role)
            if (projectId) params.set('projectId', projectId)

            const nextDrill =
              period && drillState
                ? drillDownRowState(drillState, row.key, {
                    familyHasChildren:
                      (familyChildCounts?.get(row.key) ?? 0) > 0,
                  })
                : null
            const drillHref =
              period && nextDrill ? buildAiDeliveryHref(period, nextDrill) : null

            const cost = formatUsageRowCost(row)
            const tokens = totalRowTokens(row)
            const duration = formatUsageDuration(row.averageDurationMs)

            let attribution: ReactNode
            if (dimension === 'model') {
              attribution = (
                <div className="flex flex-wrap items-center gap-2">
                  <ModelName
                    modelKey={row.key === 'unknown' ? null : row.key}
                    rawModelIdentifier={row.label}
                    name={row.label}
                    showEffort={false}
                    size={14}
                  />
                  {drillHref ? (
                    <Link
                      href={drillHref}
                      className="text-fg-muted hover:text-fg text-caption underline-offset-4 hover:underline"
                    >
                      By effort ›
                    </Link>
                  ) : row.key !== 'unknown' ? (
                    <Link
                      href={`/reports/runs?${params}`}
                      className="text-fg-muted hover:text-fg text-caption underline-offset-4 hover:underline"
                    >
                      Reports
                    </Link>
                  ) : null}
                </div>
              )
            } else if (dimension === 'model-effort') {
              const split = splitModelEffort(row.key, row.label)
              const effortText = split.effort
                ? row.requested
                  ? `${split.effort} (requested)`
                  : split.effort
                : null
              attribution = (
                <ModelName
                  modelKey={split.modelKey}
                  rawModelIdentifier={split.modelLabel}
                  name={split.modelLabel}
                  effort={effortText}
                  showEffort={effortText !== null}
                  size={14}
                />
              )
            } else if (dimension === 'effort') {
              attribution = (
                <span>
                  {row.label}
                  {row.requested ? (
                    <span className="text-fg-muted ml-1 text-caption">
                      (requested)
                    </span>
                  ) : null}
                </span>
              )
            } else if (drillHref) {
              attribution = (
                <Link href={drillHref} className={linkClass}>
                  {row.label}
                </Link>
              )
            } else if (row.key !== 'unknown') {
              attribution = (
                <Link href={`/reports/runs?${params}`} className={linkClass}>
                  {row.label}
                </Link>
              )
            } else {
              attribution = row.label
            }

            return (
              <TableRow
                key={row.key}
                data-slot="usage-row"
                className="px-card block py-3 md:table-row md:p-0"
              >
                <TableCell className="text-fg block h-auto px-0 pt-0 pb-2 font-medium md:table-cell md:px-4 md:py-2 md:font-normal">
                  {attribution}
                </TableCell>
                <TableCell className="flex h-auto items-baseline justify-between gap-2 px-0 py-0.5 text-right tabular-nums md:table-cell md:px-4 md:py-2">
                  <span className="text-fg-muted text-caption font-normal md:hidden">
                    Executions
                  </span>
                  <span>{row.executions}</span>
                </TableCell>
                <TableCell className="flex h-auto items-baseline justify-between gap-2 px-0 py-0.5 text-right tabular-nums md:table-cell md:px-4 md:py-2">
                  <span className="text-fg-muted text-caption font-normal md:hidden">
                    Completed
                  </span>
                  <span>{row.completed}</span>
                </TableCell>
                <TableCell className="flex h-auto items-baseline justify-between gap-2 px-0 py-0.5 text-right tabular-nums md:table-cell md:px-4 md:py-2">
                  <span className="text-fg-muted text-caption font-normal md:hidden">
                    Failed
                  </span>
                  <span>{row.failed}</span>
                </TableCell>
                <TableCell className="flex h-auto items-baseline justify-between gap-2 px-0 py-0.5 text-right tabular-nums md:table-cell md:px-4 md:py-2">
                  <span className="text-fg-muted text-caption font-normal md:hidden">
                    Issues
                  </span>
                  <span>{row.distinctIssues}</span>
                </TableCell>
                <TableCell className="flex h-auto items-baseline justify-between gap-2 px-0 py-0.5 text-right tabular-nums md:table-cell md:px-4 md:py-2">
                  <span className="text-fg-muted text-caption font-normal md:hidden">
                    Tokens
                  </span>
                  <span>{formatCompactTokens(tokens)}</span>
                </TableCell>
                <TableCell className="flex h-auto items-baseline justify-between gap-2 px-0 py-0.5 text-right tabular-nums md:table-cell md:px-4 md:py-2">
                  <span className="text-fg-muted text-caption font-normal md:hidden">
                    Cost
                  </span>
                  <div className="flex flex-col items-end">
                    <span>{cost.primary}</span>
                    {!cost.isUnknown ? (
                      <span className="text-fg-muted text-caption">
                        {cost.basisLabel}
                      </span>
                    ) : null}
                    {cost.unpricedNote ? (
                      <span className="text-fg-muted text-caption">
                        {cost.unpricedNote}
                      </span>
                    ) : null}
                  </div>
                </TableCell>
                <TableCell className="flex h-auto items-baseline justify-between gap-2 px-0 py-0.5 text-right tabular-nums md:table-cell md:px-4 md:py-2">
                  <span className="text-fg-muted text-caption font-normal md:hidden">
                    Avg duration
                  </span>
                  <span>{duration}</span>
                </TableCell>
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

import Link from 'next/link'
import type { AiDeliveryUsageRow } from '@876/projects'
import { AppError } from '@876/ui/app-error'

import type { AiDeliveryReportQuery, AiDeliveryExport } from '@/types/reporting'
import { CsvExportLink } from '@876/projects-ui/reports/csv-export-link'
import { aiDeliveryExportHref } from '../report-query'
import { projects } from '@/lib/clients/projects'

function Section({
  title,
  children,
  report,
  period,
}: {
  title: string
  children: React.ReactNode
  report: AiDeliveryExport
  period: AiDeliveryReportQuery
}) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{title}</h2>
        <CsvExportLink
          href={aiDeliveryExportHref(report, period)}
          download={`ai-delivery-${report.replace('/', '-')}.csv`}
          label={`Export ${title.toLowerCase()} CSV`}
        />
      </div>
      {children}
    </section>
  )
}

function MetricTable({ totals }: { totals: Record<string, number> }) {
  const entries = Object.entries(totals)
  if (entries.length === 0)
    return <p className="text-muted-foreground text-sm">No activity</p>

  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left">
          <th scope="col" className="py-1 pr-4 font-medium">
            Metric
          </th>
          <th scope="col" className="py-1 text-right font-medium tabular-nums">
            Value
          </th>
        </tr>
      </thead>
      <tbody>
        {entries.map(([metric, count]) => (
          <tr key={metric} className="border-t">
            <td className="py-1 pr-4 capitalize">
              {metric.replace(/([a-z])([A-Z])/g, '$1 $2')}
            </td>
            <td className="py-1 text-right tabular-nums">{count}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export async function AiDeliveryOverviewData({
  orgId,
  period,
}: {
  orgId: string
  period: AiDeliveryReportQuery
}) {
  const overview = await projects.reports.aiDelivery.overview(orgId, period)
  return (
    <Section title="Overview" report="overview" period={period}>
      {overview.error ? (
        <AppError
          title="The AI Delivery overview could not be loaded"
          error={overview.error}
          variant="banner"
        />
      ) : (
        <MetricTable totals={overview.data.totals} />
      )}
    </Section>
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
  return (
    <Section
      title={`Usage by ${dimension}`}
      report={`usage/${dimension}`}
      period={period}
    >
      {result.error ? (
        <AppError
          title={`${dimension[0].toUpperCase()}${dimension.slice(1)} usage could not be loaded`}
          error={result.error}
          variant="banner"
        />
      ) : (
        <UsageTable
          rows={result.data.rows}
          dimension={dimension}
          projectId={period.projectId}
        />
      )}
    </Section>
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
  return (
    <Section title="Orchestration" report="orchestration" period={period}>
      {orchestration.error ? (
        <AppError
          title="Orchestration could not be loaded"
          error={orchestration.error}
          variant="banner"
        />
      ) : (
        <div className="space-y-4">
          <MetricTable totals={orchestration.data.totals} />
          <h3 className="text-sm font-medium">Orchestrator models</h3>
          <UsageTable
            rows={orchestration.data.models}
            dimension="model"
            role="orchestrator"
            projectId={period.projectId}
          />
          <h3 className="text-sm font-medium">Orchestrator harnesses</h3>
          <UsageTable
            rows={orchestration.data.harnesses}
            dimension="harness"
            role="orchestrator"
            projectId={period.projectId}
          />
        </div>
      )}
    </Section>
  )
}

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
        <AppError
          title="Retries could not be loaded"
          error={retries.error}
          variant="banner"
        />
      ) : retries.data.rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">No retries</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left">
              <th scope="col" className="py-1 pr-4 font-medium">
                Model
              </th>
              <th scope="col" className="py-1 pr-4 font-medium">
                Harness
              </th>
              <th
                scope="col"
                className="py-1 text-right font-medium tabular-nums"
              >
                Executions
              </th>
              <th
                scope="col"
                className="py-1 text-right font-medium tabular-nums"
              >
                Retries
              </th>
              {['Quota exhausted', 'Failed', 'Killed'].map((label) => (
                <th
                  key={label}
                  scope="col"
                  className="py-1 text-right font-medium"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {retries.data.rows.map((row, index) => (
              <tr
                key={`${row.modelKey ?? 'unknown'}-${row.harnessKey ?? 'unknown'}-${index}`}
                className="border-t"
              >
                <td className="py-1 pr-4">{row.modelKey ?? 'Unknown'}</td>
                <td className="py-1 pr-4">{row.harnessKey ?? 'Unknown'}</td>
                <td className="py-1 text-right tabular-nums">
                  {row.executions}
                </td>
                <td className="py-1 text-right tabular-nums">
                  {row.retryExecutions}
                </td>
                {[row.quotaExhausted, row.failed, row.killed].map(
                  (count, index) => (
                    <td key={index} className="py-1 text-right tabular-nums">
                      {count}
                    </td>
                  )
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Section>
  )
}

export async function AiDeliveryOutcomesData({
  orgId,
  period,
}: {
  orgId: string
  period: AiDeliveryReportQuery
}) {
  const outcomes = await projects.reports.aiDelivery.outcomes(orgId, period)
  return (
    <Section title="Outcomes" report="outcomes" period={period}>
      {outcomes.error ? (
        <AppError
          title="Outcomes could not be loaded"
          error={outcomes.error}
          variant="banner"
        />
      ) : outcomes.data.executions.length === 0 &&
        outcomes.data.reports.length === 0 ? (
        <p className="text-muted-foreground text-sm">No outcomes</p>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <h3 className="text-sm font-medium">
              Executions by status{' '}
              <span className="text-muted-foreground font-normal tabular-nums">
                {outcomes.data.executions.reduce(
                  (sum, row) => sum + row.count,
                  0
                )}
              </span>
            </h3>
            <ul className="space-y-1 text-sm">
              {outcomes.data.executions.map((row, index) => (
                <li
                  key={`execution-${row.status ?? 'unknown'}-${row.role}-${index}`}
                  className="flex flex-wrap gap-x-2"
                >
                  <span>{row.role}</span>
                  <span className="text-muted-foreground">
                    {row.modelKey ?? 'Unknown model'} ·{' '}
                    {row.harnessKey ?? 'Unknown harness'} ·{' '}
                    {row.routeKey ?? 'Unknown route'}
                  </span>
                  <span className="text-muted-foreground">
                    · {row.status ?? 'unknown status'}
                  </span>
                  <span className="tabular-nums">{row.count}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-1.5">
            <h3 className="text-sm font-medium">
              Reports by outcome{' '}
              <span className="text-muted-foreground font-normal tabular-nums">
                {outcomes.data.reports.reduce((sum, row) => sum + row.count, 0)}
              </span>
            </h3>
            <ul className="space-y-1 text-sm">
              {outcomes.data.reports.map((row, index) => (
                <li
                  key={`report-${row.outcome ?? 'unknown'}-${row.role}-${index}`}
                  className="flex flex-wrap gap-x-2"
                >
                  <span>{row.role}</span>
                  <span className="text-muted-foreground">
                    {row.modelKey ?? 'Unknown model'} ·{' '}
                    {row.harnessKey ?? 'Unknown harness'} ·{' '}
                    {row.routeKey ?? 'Unknown route'}
                  </span>
                  <span className="text-muted-foreground">
                    · {row.outcome ?? 'no outcome yet'}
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
    return <p className="text-muted-foreground text-sm">No {dimension} usage</p>

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {[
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
            ].map((label) => (
              <th
                key={label}
                scope="col"
                className="px-2 py-1 text-left font-medium"
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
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
              <tr key={row.key} className="border-t">
                <td className="px-2 py-1">
                  {row.key !== 'unknown' ? (
                    <Link
                      href={`/reports/delivery?${params}`}
                      className="underline underline-offset-4"
                    >
                      {row.label}
                    </Link>
                  ) : (
                    row.label
                  )}
                </td>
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
                  <td key={index} className="px-2 py-1 tabular-nums">
                    {value}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="text-muted-foreground mt-2 text-xs">
        Report links show submission history across all dates; execution counts
        use the selected creation period.
      </p>
    </div>
  )
}

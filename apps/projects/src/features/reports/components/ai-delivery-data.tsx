import Link from 'next/link'
import type { ReactNode } from 'react'
import type { AiDeliveryUsageRow } from '@876/projects'

import type { AiDeliveryReportQuery, AiDeliveryExport } from '@/types/reporting'
import { CsvExportLink } from '@/features/reports/components/csv-export-link'
import { aiDeliveryExportHref } from '../report-query'
import { projects } from '@/lib/clients/projects'
import { ProjectsTable } from '@/design-system/data/projects-table'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-fg text-[13.5px] font-medium">{title}</h2>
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
    return <p className="text-fg-muted text-[12.5px]">No activity</p>

  return (
    <div className="border-line min-w-0 overflow-x-auto border-y">
      <ProjectsTable
        caption="Totals"
        columns={[
          { key: 'metric', header: 'Metric' },
          { key: 'value', header: 'Value', className: 'text-right' },
        ]}
      >
        {entries.map(([metric, count]) => (
          <tr key={metric}>
            <td className="text-fg capitalize">
              {metric.replace(/([a-z])([A-Z])/g, '$1 $2')}
            </td>
            <td className="text-right tabular-nums">{count}</td>
          </tr>
        ))}
      </ProjectsTable>
    </div>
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
        <ProjectsNotice
          title="The AI Delivery overview could not be loaded"
          description={overview.error.message}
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
        <ProjectsNotice
          title={`${dimension[0].toUpperCase()}${dimension.slice(1)} usage could not be loaded`}
          description={result.error.message}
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
        <ProjectsNotice
          title="Orchestration could not be loaded"
          description={orchestration.error.message}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <MetricTable totals={orchestration.data.totals} />
          <h3 className="text-fg text-[12.5px] font-medium">
            Orchestrator models
          </h3>
          <UsageTable
            rows={orchestration.data.models}
            dimension="model"
            role="orchestrator"
            projectId={period.projectId}
          />
          <h3 className="text-fg text-[12.5px] font-medium">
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
        <ProjectsNotice
          title="Retries could not be loaded"
          description={retries.error.message}
        />
      ) : retries.data.rows.length === 0 ? (
        <p className="text-fg-muted text-[12.5px]">No retries</p>
      ) : (
        <div className="border-line min-w-0 overflow-x-auto border-y">
          <ProjectsTable caption="Retries by model" columns={RETRY_COLUMNS}>
            {retries.data.rows.map((row, index) => (
              <tr
                key={`${row.modelKey ?? 'unknown'}-${row.harnessKey ?? 'unknown'}-${index}`}
              >
                <td className="text-fg">{row.modelKey ?? 'Unknown'}</td>
                <td className="text-fg">{row.harnessKey ?? 'Unknown'}</td>
                <td className="text-right tabular-nums">{row.executions}</td>
                <td className="text-right tabular-nums">
                  {row.retryExecutions}
                </td>
                {[row.quotaExhausted, row.failed, row.killed].map(
                  (count, cellIndex) => (
                    <td key={cellIndex} className="text-right tabular-nums">
                      {count}
                    </td>
                  )
                )}
              </tr>
            ))}
          </ProjectsTable>
        </div>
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
  const plural = `Results`
  return (
    <Section title={plural} report="results" period={period}>
      {results.error ? (
        <ProjectsNotice
          title={`${plural} could not be loaded`}
          description={results.error.message}
        />
      ) : results.data.executions.length === 0 &&
        results.data.reports.length === 0 ? (
        <p className="text-fg-muted text-[12.5px]">No {plural.toLowerCase()}</p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <h3 className="text-fg text-[12.5px] font-medium">
              Executions by status{' '}
              <span className="text-fg-muted font-normal tabular-nums">
                {results.data.executions.reduce(
                  (sum, row) => sum + row.count,
                  0
                )}
              </span>
            </h3>
            <ul className="flex flex-col gap-1 text-[12.5px]">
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
            <h3 className="text-fg text-[12.5px] font-medium">
              Reports by {'Result'.toLowerCase()}{' '}
              <span className="text-fg-muted font-normal tabular-nums">
                {results.data.reports.reduce((sum, row) => sum + row.count, 0)}
              </span>
            </h3>
            <ul className="flex flex-col gap-1 text-[12.5px]">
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
    return <p className="text-fg-muted text-[12.5px]">No {dimension} usage</p>

  return (
    <div className="min-w-0">
      <div className="border-line min-w-0 overflow-x-auto border-y">
        <ProjectsTable
          caption={`Usage by ${dimension}`}
          columns={USAGE_COLUMNS}
        >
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
              <tr key={row.key}>
                <td className="text-fg">
                  {row.key !== 'unknown' ? (
                    <Link
                      href={`/reports/delivery?${params}`}
                      className={linkClass}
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
                  <td key={index} className="text-right tabular-nums">
                    {value}
                  </td>
                ))}
              </tr>
            )
          })}
        </ProjectsTable>
      </div>
      <p className="text-fg-muted mt-2 text-[11.5px]">
        Report links show submission history across all dates; execution counts
        use the selected creation period.
      </p>
    </div>
  )
}

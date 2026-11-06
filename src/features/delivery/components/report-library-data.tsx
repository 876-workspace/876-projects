import Link from 'next/link'
import { projects } from '@/lib/clients/projects'
import { resolveExecutionAttribution } from '../lib/execution-attribution.js'
import {
  reportLibraryHref,
  resolveReportLibraryQuery,
} from '../lib/report-library-query.js'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import {
  ProjectsTable,
  ProjectsTableEmpty,
} from '@/design-system/data/projects-table'
import { ProjectsTableRow } from '@/design-system/data/projects-table-row'
import { StatusChip } from '@/design-system/data/status-dot'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export async function ReportLibraryData({
  orgId,

  searchParams,
}: {
  orgId: string

  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const raw = await searchParams
  const query = resolveReportLibraryQuery(raw)
  if (!query.success)
    return (
      <ProjectsNotice
        title="Invalid report filters"
        description="Check dates and selected values."
      />
    )
  const result = await projects.delivery.reports.list(orgId, query.data)
  if (result.error)
    return (
      <ProjectsNotice
        title="Run reports unavailable"
        description={result.error.message}
      />
    )
  return (
    <div className="flex flex-col gap-5">
      <p className="text-fg-muted text-small">
        Newest submissions first · {result.data.data.length} reports on this
        page
      </p>
      <ProjectsTable
        caption="Run reports"
        columns={[
          { key: 'report', header: 'Report' },
          { key: 'kind', header: 'Kind' },
          { key: 'status', header: 'Status' },
          { key: 'result', header: 'Result' },
          { key: 'agent', header: 'Agent' },
          { key: 'submitted', header: 'Submitted' },
        ]}
      >
        {!result.data.data.length ? (
          <ProjectsTableEmpty
            colSpan={6}
            title="No reports match these filters"
          />
        ) : null}
        {result.data.data.map((report) => (
          <ProjectsTableRow
            key={report.id}
            href={`/reports/runs/${report.id}`}
          >
            <td>
              <Link
                className={`${linkClass} text-fg text-body font-medium no-underline hover:underline`}
                href={`/reports/runs/${report.id}`}
              >
                {report.title}
              </Link>
              <p className="text-fg-muted text-caption mt-1">
                <Link
                  className={linkClass}
                  href={`/issues/${report.issueIdentifier}`}
                >
                  {report.issueIdentifier}
                </Link>{' '}
                ·{' '}
                <Link
                  className={linkClass}
                  href={`/runs/${report.runId}`}
                >
                  {report.runNumber > 1
                    ? `Attempt ${report.runNumber}`
                    : 'Run'}
                </Link>{' '}
                · {report.projectKey}
              </p>
              <p className="text-fg-muted text-caption mt-1 max-w-prose truncate">
                {report.summary}
              </p>
            </td>
            <td className="capitalize">{report.kind}</td>
            <td>
              <StatusChip
                tone={
                  report.status === 'final'
                    ? 'positive'
                    : report.status === 'partial'
                      ? 'warning'
                      : 'neutral'
                }
              >
                {report.status}
              </StatusChip>
            </td>
            <td>{report.result ?? '—'}</td>
            <td className="text-small">
              {resolveExecutionAttribution(report).model.name} ·{' '}
              {resolveExecutionAttribution(report).harness.name} · {report.role}
            </td>
            <td
              className="projects-numeric"
              title={new Date(report.submittedAt * 1000).toISOString()}
            >
              {new Date(report.submittedAt * 1000).toLocaleDateString('en-GB', {
                timeZone: 'UTC',
              })}
            </td>
          </ProjectsTableRow>
        ))}
      </ProjectsTable>
      <nav
        aria-label="Report library pagination"
        className="projects-table-card-footer"
      >
        <span>{result.data.data.length} reports on this page</span>
        {raw.startingAfter ? (
          <Link className={linkClass} href={reportLibraryHref(raw)}>
            Newest reports
          </Link>
        ) : null}
        {result.data.has_more && result.data.data.at(-1) ? (
          <Link
            className={linkClass}
            href={reportLibraryHref(raw, result.data.data.at(-1)!.id)}
          >
            Older reports
          </Link>
        ) : null}
      </nav>
    </div>
  )
}

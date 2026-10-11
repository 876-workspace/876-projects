import Link from 'next/link'
import { projects } from '@/lib/clients/projects'
import { resolveExecutionAttribution } from '../lib/execution-attribution'
import {
  reportLibraryHref,
  resolveReportLibraryQuery,
} from '../lib/report-library-query'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'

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
        title="Delivery reports unavailable"
        description={result.error.message}
      />
    )
  return (
    <div className="flex flex-col gap-5">
      <p className="text-fg-muted text-[12.5px]">
        Newest submissions first · {result.data.data.length} reports on this
        page
      </p>
      <ul className="divide-line divide-y">
        {result.data.data.map((report) => (
          <li key={report.id} className="flex flex-col gap-2 py-4 first:pt-0">
            <Link
              className={`${linkClass} text-fg font-medium`}
              href={`/reports/delivery/${report.id}`}
            >
              {report.title}
            </Link>
            <p className="text-fg text-[12.5px]">
              <Link
                className={linkClass}
                href={`/issues/${report.issueIdentifier}`}
              >
                {report.issueIdentifier}
              </Link>{' '}
              ·{' '}
              <Link
                className={linkClass}
                href={`/delivery/runs/${report.runId}`}
              >
                Run #{report.runNumber}
              </Link>{' '}
              · {report.projectKey}
            </p>
            <p className="text-fg text-[12.5px]">
              {resolveExecutionAttribution(report).model.name} ·{' '}
              {resolveExecutionAttribution(report).harness.name} · {report.role}
            </p>
            <p className="text-fg-muted text-[12.5px]">
              {report.kind} · {report.status} ·{' '}
              {report.outcome ?? 'Outcome unknown'} ·{' '}
              {new Date(report.submittedAt * 1000).toISOString()}
            </p>
            <p className="text-fg text-[12.5px] break-words">
              {report.summary}
            </p>
          </li>
        ))}
      </ul>
      {!result.data.data.length ? (
        <p className="text-fg text-[12.5px]">No reports match these filters.</p>
      ) : null}
      <nav
        aria-label="Report library pagination"
        className="flex gap-4 text-[12.5px]"
      >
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

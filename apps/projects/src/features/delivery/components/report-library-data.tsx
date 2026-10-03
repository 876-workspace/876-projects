import Link from 'next/link'
import { AppError } from '@876/ui/app-error'
import { projects } from '@/lib/clients/projects'
import { resolveExecutionAttribution } from '../lib/execution-attribution'
import {
  reportLibraryHref,
  resolveReportLibraryQuery,
} from '../lib/report-library-query'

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
      <p role="alert" className="text-destructive">
        Invalid report filters. Check dates and selected values.
      </p>
    )
  const result = await projects.delivery.reports.list(orgId, query.data)
  if (result.error)
    return (
      <AppError
        title="Delivery reports unavailable"
        error={result.error}
        variant="banner"
      />
    )
  return (
    <div className="space-y-5">
      <p className="text-muted-foreground text-sm">
        Newest submissions first · {result.data.data.length} reports on this
        page
      </p>
      <ul className="divide-y">
        {result.data.data.map((report) => (
          <li key={report.id} className="space-y-2 py-4">
            <Link
              className="font-medium underline"
              href={`/reports/delivery/${report.id}`}
            >
              {report.title}
            </Link>
            <p className="text-sm">
              <Link
                className="underline"
                href={`/issues/${report.issueIdentifier}`}
              >
                {report.issueIdentifier}
              </Link>{' '}
              ·{' '}
              <Link
                className="underline"
                href={`/delivery/runs/${report.runId}`}
              >
                Run #{report.runNumber}
              </Link>{' '}
              · {report.projectKey}
            </p>
            <p className="text-sm">
              {resolveExecutionAttribution(report).model.name} ·{' '}
              {resolveExecutionAttribution(report).harness.name} · {report.role}
            </p>
            <p className="text-muted-foreground text-sm">
              {report.kind} · {report.status} ·{' '}
              {report.outcome ?? 'Outcome unknown'} ·{' '}
              {new Date(report.submittedAt * 1000).toISOString()}
            </p>
            <p className="text-sm break-words">{report.summary}</p>
          </li>
        ))}
      </ul>
      {!result.data.data.length ? <p>No reports match these filters.</p> : null}
      <nav
        aria-label="Report library pagination"
        className="flex gap-4 text-sm"
      >
        {raw.startingAfter ? (
          <Link className="underline" href={reportLibraryHref(raw)}>
            Newest reports
          </Link>
        ) : null}
        {result.data.has_more && result.data.data.at(-1) ? (
          <Link
            className="underline"
            href={reportLibraryHref(raw, result.data.data.at(-1)!.id)}
          >
            Older reports
          </Link>
        ) : null}
      </nav>
    </div>
  )
}

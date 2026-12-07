import { projects } from '@/lib/clients/projects'
import { resolveExecutionAttribution } from '../lib/execution-attribution.js'
import {
  reportLibraryHref,
  resolveReportLibraryQuery,
} from '../lib/report-library-query.js'
import { DataTablePagination } from '@/design-system/data/data-table-pagination'
import { Callout } from '@/design-system/data/callout'
import {
  ReportLibraryTable,
  type ReportLibraryRow,
} from './report-library-table'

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
      <Callout tone="negative" role="alert" label="Invalid report filters">
        Check dates and selected values.
      </Callout>
    )
  const result = await projects.delivery.reports.list(orgId, query.data)
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label="Run reports unavailable">
        {result.error.message}
      </Callout>
    )
  const rows = result.data.data
  const uniqueKinds = new Set(rows.map((r) => r.kind))
  const foldKind = rows.length >= 2 && uniqueKinds.size === 1
  const previousHref = raw.startingAfter ? reportLibraryHref(raw) : null
  const nextHref =
    result.data.has_more && rows.at(-1)
      ? reportLibraryHref(raw, rows.at(-1)!.id)
      : null

  const tableRows: ReportLibraryRow[] = rows.map((report) => {
    const attribution = resolveExecutionAttribution(report)
    const submittedDate = new Date(report.submittedAt * 1000)
    return {
      id: report.id,
      title: report.title,
      href: `/reports/runs/${report.id}`,
      issueIdentifier: report.issueIdentifier,
      runId: report.runId,
      runNumber: report.runNumber,
      projectKey: report.projectKey,
      summary: report.summary,
      kind: report.kind,
      status: report.status,
      result: report.result ?? null,
      agentLabel: `${attribution.model.name} · ${attribution.harness.name} · ${report.role}`,
      submittedLabel: submittedDate.toLocaleDateString('en-GB', {
        timeZone: 'UTC',
      }),
      submittedIso: submittedDate.toISOString(),
    }
  })

  return (
    <div className="flex flex-col gap-3">
      <p className="text-fg-muted text-caption px-4 pt-3">
        Newest submissions first
        {foldKind && rows[0] ? ` · All ${rows[0].kind}` : ''}
      </p>
      <ReportLibraryTable rows={tableRows} foldKind={foldKind} />
      <div className="px-card pt-2 pb-4">
        <DataTablePagination
          className="w-full"
          ariaLabel="Report library pagination"
          countLabel={`${rows.length} ${rows.length === 1 ? 'report' : 'reports'} on this page`}
          previousHref={previousHref}
          nextHref={nextHref}
          previousLabel="Newest reports"
          nextLabel="Older reports"
        />
      </div>
    </div>
  )
}

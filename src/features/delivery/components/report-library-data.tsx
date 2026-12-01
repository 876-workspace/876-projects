import Link from 'next/link'
import { projects } from '@/lib/clients/projects'
import { resolveExecutionAttribution } from '../lib/execution-attribution.js'
import {
  reportLibraryHref,
  resolveReportLibraryQuery,
} from '../lib/report-library-query.js'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { DataTablePagination } from '@/design-system/data/data-table-pagination'
import { Empty, EmptyHeader, EmptyTitle } from '@/design-system/data/empty'
import { Badge } from '@/design-system/primitives/badge'
import { RecordTableRow } from '@/components/patterns/record-table-row'
import { Callout } from '@/design-system/data/callout'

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
  const columns = [
    { key: 'report', header: 'Report' },
    ...(!foldKind ? [{ key: 'kind', header: 'Kind' }] : []),
    { key: 'status', header: 'Status' },
    { key: 'result', header: 'Result' },
    { key: 'agent', header: 'Agent' },
    { key: 'submitted', header: 'Submitted' },
  ]
  const previousHref = raw.startingAfter ? reportLibraryHref(raw) : null
  const nextHref =
    result.data.has_more && rows.at(-1)
      ? reportLibraryHref(raw, rows.at(-1)!.id)
      : null

  return (
    <div className="flex flex-col gap-3">
      <p className="text-fg-muted text-caption px-4 pt-3">
        Newest submissions first
        {foldKind && rows[0] ? ` · All ${rows[0].kind}` : ''}
      </p>
      <Table>
        <TableCaption className="sr-only">Run reports</TableCaption>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column.key}>{column.header}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {!rows.length ? (
            <TableRow>
              <TableCell colSpan={columns.length} className="py-8">
                <Empty>
                  <EmptyHeader>
                    <EmptyTitle>No reports match these filters</EmptyTitle>
                  </EmptyHeader>
                </Empty>
              </TableCell>
            </TableRow>
          ) : null}
          {rows.map((report) => {
            const isResultException = report.result === 'partial'
            return (
              <RecordTableRow
                key={report.id}
                href={`/reports/runs/${report.id}`}
              >
                <TableCell className="whitespace-normal">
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
                    <Link className={linkClass} href={`/runs/${report.runId}`}>
                      {report.runNumber > 1
                        ? `Attempt ${report.runNumber}`
                        : 'Run'}
                    </Link>{' '}
                    · {report.projectKey}
                  </p>
                  <p className="text-fg-muted text-caption mt-1 max-w-prose truncate">
                    {report.summary}
                  </p>
                </TableCell>
                {!foldKind ? (
                  <TableCell className="text-fg-muted text-small capitalize">
                    {report.kind}
                  </TableCell>
                ) : null}
                <TableCell>
                  {report.status === 'final' || isResultException ? (
                    <span className="text-fg-muted text-small capitalize">
                      {report.status}
                    </span>
                  ) : (
                    <Badge
                      tone={report.status === 'partial' ? 'warning' : 'neutral'}
                    >
                      {report.status}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  {isResultException ? (
                    <Badge tone="warning">{report.result}</Badge>
                  ) : (
                    <span className="text-fg-muted text-small">
                      {report.result ?? '—'}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-fg-muted text-small">
                  {resolveExecutionAttribution(report).model.name} ·{' '}
                  {resolveExecutionAttribution(report).harness.name} ·{' '}
                  {report.role}
                </TableCell>
                <TableCell
                  className="text-fg-muted tabular-nums"
                  title={new Date(report.submittedAt * 1000).toISOString()}
                >
                  {new Date(report.submittedAt * 1000).toLocaleDateString(
                    'en-GB',
                    {
                      timeZone: 'UTC',
                    }
                  )}
                </TableCell>
              </RecordTableRow>
            )
          })}
        </TableBody>
      </Table>
      <div className="px-card pb-4 pt-2">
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

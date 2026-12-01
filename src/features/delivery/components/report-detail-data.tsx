import Link from 'next/link'
import { Markdown } from '@/components/ui/components/markdown'
import { Badge } from '@/design-system/primitives/badge'
import { PageDescription, PageTitle } from '@/design-system/layout/page'
import { ReportReviewContext } from '@/features/reviews/report-review-context'
import { loadReportDetail } from '../lib/load-report-detail.js'
import { ExecutionAttribution } from './execution-attribution.js'
import { Callout } from '@/design-system/data/callout'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

export async function ReportDetailData({
  orgId,

  params,
  searchParams,
}: {
  orgId: string

  params: Promise<{ reportId: string }>
  searchParams: Promise<{ reportCursor?: string }>
}) {
  const [{ reportId }, query] = await Promise.all([params, searchParams])
  const result = await loadReportDetail(orgId, reportId, query.reportCursor)
  if (result.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Run report could not be loaded"
      >
        {result.error.message}
      </Callout>
    )
  const { report, context, project } = result.data
  const execution = context.data?.execution
  const issue = context.data?.issue
  const history = context.data?.reports
  const latestVisible = history?.data?.data.reduce<
    (typeof history.data.data)[number] | null
  >(
    (latest, entry) =>
      !latest || entry.sequence > latest.sequence ? entry : latest,
    null
  )
  return (
    <article className="flex min-w-0 flex-col gap-6">
      <nav
        aria-label="Report provenance"
        className="text-fg text-small flex flex-wrap gap-3"
      >
        {project?.data ? (
          <Link className={linkClass} href={`/projects/${project.data.slug}`}>
            {project.data.name}
          </Link>
        ) : null}
        {issue?.data && 'identifier' in issue.data ? (
          <Link className={linkClass} href={`/issues/${issue.data.identifier}`}>
            {issue.data.identifier}
          </Link>
        ) : null}
        {execution ? (
          <>
            <Link className={linkClass} href={`/runs/${execution.runId}`}>
              Run
            </Link>
            <Link
              className={linkClass}
              href={`/runs/executions/${execution.id}`}
            >
              Execution and evidence
            </Link>
          </>
        ) : null}
        <span aria-current="page" className="text-fg-muted">
          Report #{report.sequence}
        </span>
      </nav>
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <PageTitle>{report.title}</PageTitle>
          <Badge
            variant="dot"
            tone={report.status === 'final' ? 'positive' : 'info'}
          >
            <span className="capitalize">{report.status}</span>
          </Badge>
        </div>
        <p className="text-fg-muted text-small capitalize">
          {report.kind} · {report.result ?? 'Result unknown'}
        </p>
        {execution ? <ExecutionAttribution execution={execution} /> : null}
        <p className="text-fg-muted text-small">
          Submitted {new Date(report.submittedAt * 1000).toISOString()}
          {report.finalizedAt === null
            ? ''
            : ` · Finalized ${new Date(report.finalizedAt * 1000).toISOString()}`}
        </p>
        {execution ? (
          <p className="text-fg text-small">
            {execution.accepted
              ? 'Execution accepted'
              : 'Execution not accepted'}{' '}
            ·{' '}
            {execution.startedAt !== null && execution.finishedAt !== null
              ? `${Math.max(0, execution.finishedAt - execution.startedAt)} seconds`
              : 'Final duration unavailable'}
          </p>
        ) : null}
        {report.summary ? (
          <PageDescription>{report.summary}</PageDescription>
        ) : null}
      </header>
      {execution ? (
        <nav
          aria-label="Related run evidence"
          className="text-fg text-small flex flex-wrap gap-4"
        >
          {execution.parentExecutionId ? (
            <Link
              className={linkClass}
              href={`/runs/executions/${execution.parentExecutionId}`}
            >
              Parent orchestrator
            </Link>
          ) : null}
          {execution.stepId || execution.briefId ? (
            <Link
              className={linkClass}
              href={`/runs/executions/${execution.id}#assignment`}
            >
              Assigned step and brief
            </Link>
          ) : null}
          <Link
            className={linkClass}
            href={`/runs/executions/${execution.id}#verification`}
          >
            Independent verification
          </Link>
          <Link
            className={linkClass}
            href={`/runs/${execution.runId}?section=development#development`}
          >
            Branch, commits and pull requests
          </Link>
        </nav>
      ) : null}
      {context.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Execution context unavailable"
        >
          {context.error.message}
        </Callout>
      ) : null}
      {project?.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Project context unavailable"
        >
          {project.error.message}
        </Callout>
      ) : null}
      <div className="max-w-3xl">
        <ReportReviewContext
          orgId={orgId}
          reportId={report.id}
          executionId={execution?.id ?? null}
        >
          <Markdown content={report.bodyMarkdown} />
        </ReportReviewContext>
      </div>
      {report.supersedesReportId ? (
        <p className="text-fg text-small">
          Supersedes{' '}
          <Link
            className={linkClass}
            href={`/reports/runs/${report.supersedesReportId}`}
          >
            previous report
          </Link>
          .
        </p>
      ) : null}
      <section className="flex flex-col gap-3">
        <h2 className="text-fg text-small font-medium">Report history</h2>
        {history?.error ? (
          <Callout
            tone="negative"
            role="alert"
            label="Report history unavailable"
          >
            {history.error.message}
          </Callout>
        ) : history?.data ? (
          <>
            <p className="text-fg-muted text-small">
              Earlier partial reports remain part of the delivery record. Final
              and superseded states describe each version.
            </p>
            <ol className="flex flex-col gap-2">
              {history.data.data.map((version) => (
                <li key={version.id} className="text-fg text-small">
                  <Link
                    className={linkClass}
                    aria-current={version.id === report.id ? 'page' : undefined}
                    href={`/reports/runs/${version.id}`}
                  >
                    #{version.sequence} {version.title}
                  </Link>{' '}
                  · {version.status} · {version.result ?? 'Result unknown'}
                  {version.id === latestVisible?.id
                    ? query.reportCursor
                      ? ' · Latest on this page'
                      : ' · Latest report'
                    : null}
                  {version.status === 'final' ? ' · Final version' : null}
                </li>
              ))}
            </ol>
            <nav
              aria-label="Report history pagination"
              className="text-small flex gap-4"
            >
              {query.reportCursor ? (
                <Link className={linkClass} href={`/reports/runs/${report.id}`}>
                  Newest reports
                </Link>
              ) : null}
              {history.data.has_more && history.data.data.at(-1) ? (
                <Link
                  className={linkClass}
                  href={`/reports/runs/${report.id}?reportCursor=${encodeURIComponent(history.data.data.at(-1)!.id)}`}
                >
                  Older reports
                </Link>
              ) : null}
            </nav>
          </>
        ) : (
          <p className="text-fg text-small">History context unavailable.</p>
        )}
      </section>
    </article>
  )
}

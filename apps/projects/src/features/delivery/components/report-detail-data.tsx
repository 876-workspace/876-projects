import Link from 'next/link'
import { AppError } from '@876/ui/app-error'
import { Markdown } from '@876/ui/markdown'
import { loadReportDetail } from '../lib/load-report-detail'
import { ExecutionAttribution } from './execution-attribution'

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
      <AppError
        title="Delivery report could not be loaded"
        error={result.error}
        variant="banner"
      />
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
    <article className="mt-5 min-w-0 space-y-6">
      <nav
        aria-label="Report provenance"
        className="flex flex-wrap gap-3 text-sm"
      >
        {project?.data ? (
          <Link className="underline" href={`/projects/${project.data.slug}`}>
            {project.data.name}
          </Link>
        ) : null}
        {issue?.data && 'identifier' in issue.data ? (
          <Link className="underline" href={`/issues/${issue.data.identifier}`}>
            {issue.data.identifier}
          </Link>
        ) : null}
        {execution ? (
          <>
            <Link
              className="underline"
              href={`/delivery/runs/${execution.runId}`}
            >
              Delivery run
            </Link>
            <Link
              className="underline"
              href={`/delivery/executions/${execution.id}`}
            >
              Execution and evidence
            </Link>
          </>
        ) : null}
        <span aria-current="page">Report #{report.sequence}</span>
      </nav>
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold break-words">{report.title}</h1>
        <p className="text-sm capitalize">
          {report.kind} · {report.status} ·{' '}
          {report.outcome ?? 'Outcome unknown'}
        </p>
        {execution ? <ExecutionAttribution execution={execution} /> : null}
        <p className="text-muted-foreground text-sm">
          Submitted {new Date(report.submittedAt * 1000).toISOString()}
          {report.finalizedAt === null
            ? ''
            : ` · Finalized ${new Date(report.finalizedAt * 1000).toISOString()}`}
        </p>
        {execution ? (
          <p className="text-sm">
            {execution.accepted
              ? 'Execution accepted'
              : 'Execution not accepted'}{' '}
            ·{' '}
            {execution.startedAt !== null && execution.finishedAt !== null
              ? `${Math.max(0, execution.finishedAt - execution.startedAt)} seconds`
              : 'Final duration unavailable'}
          </p>
        ) : null}
        {report.summary ? <p>{report.summary}</p> : null}
      </header>
      {execution ? (
        <nav
          aria-label="Related delivery evidence"
          className="flex flex-wrap gap-4 text-sm"
        >
          {execution.parentExecutionId ? (
            <Link
              className="underline"
              href={`/delivery/executions/${execution.parentExecutionId}`}
            >
              Parent orchestrator
            </Link>
          ) : null}
          {execution.stepId || execution.briefId ? (
            <Link
              className="underline"
              href={`/delivery/executions/${execution.id}#assignment`}
            >
              Assigned step and brief
            </Link>
          ) : null}
          <Link
            className="underline"
            href={`/delivery/executions/${execution.id}#verification`}
          >
            Independent verification
          </Link>
          <Link
            className="underline"
            href={`/delivery/runs/${execution.runId}?section=development#development`}
          >
            Branch, commits and pull requests
          </Link>
        </nav>
      ) : null}
      {context.error ? (
        <AppError
          title="Execution context unavailable"
          error={context.error}
          variant="banner"
        />
      ) : null}
      {project?.error ? (
        <AppError
          title="Project context unavailable"
          error={project.error}
          variant="banner"
        />
      ) : null}
      <Markdown content={report.bodyMarkdown} />
      {report.supersedesReportId ? (
        <p className="text-sm">
          Supersedes{' '}
          <Link
            className="underline"
            href={`/reports/delivery/${report.supersedesReportId}`}
          >
            previous report
          </Link>
          .
        </p>
      ) : null}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Report history</h2>
        {history?.error ? (
          <AppError
            title="Report history unavailable"
            error={history.error}
            variant="banner"
          />
        ) : history?.data ? (
          <>
            <p className="text-muted-foreground text-sm">
              Earlier partial reports remain part of the delivery record. Final
              and superseded states describe each version.
            </p>
            <ol className="space-y-2">
              {history.data.data.map((version) => (
                <li key={version.id} className="text-sm">
                  <Link
                    className="underline"
                    aria-current={version.id === report.id ? 'page' : undefined}
                    href={`/reports/delivery/${version.id}`}
                  >
                    #{version.sequence} {version.title}
                  </Link>{' '}
                  · {version.status} · {version.outcome ?? 'Outcome unknown'}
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
              className="flex gap-4 text-sm"
            >
              {query.reportCursor ? (
                <Link
                  className="underline"
                  href={`/reports/delivery/${report.id}`}
                >
                  Newest reports
                </Link>
              ) : null}
              {history.data.has_more && history.data.data.at(-1) ? (
                <Link
                  className="underline"
                  href={`/reports/delivery/${report.id}?reportCursor=${encodeURIComponent(history.data.data.at(-1)!.id)}`}
                >
                  Older reports
                </Link>
              ) : null}
            </nav>
          </>
        ) : (
          <p className="text-sm">History context unavailable.</p>
        )}
      </section>
    </article>
  )
}

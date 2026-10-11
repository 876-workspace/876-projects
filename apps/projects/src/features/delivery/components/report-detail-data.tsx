import Link from 'next/link'
import { Markdown } from '@876/ui/markdown'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { StatusDot } from '@/design-system/data/status-dot'
import { loadReportDetail } from '../lib/load-report-detail'
import { ExecutionAttribution } from './execution-attribution'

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
      <ProjectsNotice
        title="Delivery report could not be loaded"
        description={result.error.message}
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
    <article className="flex min-w-0 flex-col gap-6">
      <nav
        aria-label="Report provenance"
        className="text-fg flex flex-wrap gap-3 text-[12.5px]"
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
            <Link
              className={linkClass}
              href={`/delivery/runs/${execution.runId}`}
            >
              Delivery run
            </Link>
            <Link
              className={linkClass}
              href={`/delivery/executions/${execution.id}`}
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
          <h1 className="projects-page-title">{report.title}</h1>
          <StatusDot tone={report.status === 'final' ? 'positive' : 'info'}>
            <span className="capitalize">{report.status}</span>
          </StatusDot>
        </div>
        <p className="text-fg-muted text-[12.5px] capitalize">
          {report.kind} · {report.outcome ?? 'Outcome unknown'}
        </p>
        {execution ? <ExecutionAttribution execution={execution} /> : null}
        <p className="text-fg-muted text-[12.5px]">
          Submitted {new Date(report.submittedAt * 1000).toISOString()}
          {report.finalizedAt === null
            ? ''
            : ` · Finalized ${new Date(report.finalizedAt * 1000).toISOString()}`}
        </p>
        {execution ? (
          <p className="text-fg text-[12.5px]">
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
          <p className="projects-page-description">{report.summary}</p>
        ) : null}
      </header>
      {execution ? (
        <nav
          aria-label="Related delivery evidence"
          className="text-fg flex flex-wrap gap-4 text-[12.5px]"
        >
          {execution.parentExecutionId ? (
            <Link
              className={linkClass}
              href={`/delivery/executions/${execution.parentExecutionId}`}
            >
              Parent orchestrator
            </Link>
          ) : null}
          {execution.stepId || execution.briefId ? (
            <Link
              className={linkClass}
              href={`/delivery/executions/${execution.id}#assignment`}
            >
              Assigned step and brief
            </Link>
          ) : null}
          <Link
            className={linkClass}
            href={`/delivery/executions/${execution.id}#verification`}
          >
            Independent verification
          </Link>
          <Link
            className={linkClass}
            href={`/delivery/runs/${execution.runId}?section=development#development`}
          >
            Branch, commits and pull requests
          </Link>
        </nav>
      ) : null}
      {context.error ? (
        <ProjectsNotice
          title="Execution context unavailable"
          description={context.error.message}
        />
      ) : null}
      {project?.error ? (
        <ProjectsNotice
          title="Project context unavailable"
          description={project.error.message}
        />
      ) : null}
      <div className="max-w-3xl">
        <Markdown content={report.bodyMarkdown} />
      </div>
      {report.supersedesReportId ? (
        <p className="text-fg text-[12.5px]">
          Supersedes{' '}
          <Link
            className={linkClass}
            href={`/reports/delivery/${report.supersedesReportId}`}
          >
            previous report
          </Link>
          .
        </p>
      ) : null}
      <section className="flex flex-col gap-3">
        <h2 className="text-fg text-[13.5px] font-medium">Report history</h2>
        {history?.error ? (
          <ProjectsNotice
            title="Report history unavailable"
            description={history.error.message}
          />
        ) : history?.data ? (
          <>
            <p className="text-fg-muted text-[12.5px]">
              Earlier partial reports remain part of the delivery record. Final
              and superseded states describe each version.
            </p>
            <ol className="flex flex-col gap-2">
              {history.data.data.map((version) => (
                <li key={version.id} className="text-fg text-[12.5px]">
                  <Link
                    className={linkClass}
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
              className="flex gap-4 text-[12.5px]"
            >
              {query.reportCursor ? (
                <Link
                  className={linkClass}
                  href={`/reports/delivery/${report.id}`}
                >
                  Newest reports
                </Link>
              ) : null}
              {history.data.has_more && history.data.data.at(-1) ? (
                <Link
                  className={linkClass}
                  href={`/reports/delivery/${report.id}?reportCursor=${encodeURIComponent(history.data.data.at(-1)!.id)}`}
                >
                  Older reports
                </Link>
              ) : null}
            </nav>
          </>
        ) : (
          <p className="text-fg text-[12.5px]">History context unavailable.</p>
        )}
      </section>
    </article>
  )
}

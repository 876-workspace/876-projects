import Link from 'next/link'
import { nowUnixSeconds } from '@876/core/timestamps'
import { AppError } from '@876/ui/app-error'
import { Markdown } from '@876/ui/markdown'
import { loadExecutionDetail } from '../lib/load-execution-detail'
import { resolveExecutionAttribution } from '../lib/execution-attribution'
import { ExecutionAttribution } from './execution-attribution'
import { RunDevelopmentPanel } from './run-detail-panels'

function timestamp(value: number | null) {
  return value === null ? 'Not recorded' : new Date(value * 1000).toISOString()
}

export async function ExecutionDetailData({
  orgId,
  params,
  searchParams,
}: {
  orgId: string
  params: Promise<{ executionId: string }>
  searchParams: Promise<{ reportCursor?: string }>
}) {
  const [{ executionId }, query] = await Promise.all([params, searchParams])
  const result = await loadExecutionDetail(
    orgId,
    executionId,
    query.reportCursor
  )
  if (result.error)
    return (
      <AppError
        title="Execution could not be loaded"
        error={result.error}
        variant="banner"
      />
    )
  const {
    execution,
    run,
    issue,
    executions,
    reports,
    checks,
    step,
    brief,
    development,
  } = result.data
  const attribution = resolveExecutionAttribution(execution)
  const siblings = executions.data?.data
    .filter((candidate) => candidate.briefId === execution.briefId)
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
  const attempt =
    execution.briefId && siblings
      ? siblings.findIndex((candidate) => candidate.id === execution.id) + 1
      : null
  const duration =
    execution.startedAt === null
      ? null
      : Math.max(
          0,
          (execution.finishedAt ?? nowUnixSeconds()) - execution.startedAt
        )
  const facts = {
    Role: execution.role,
    Status: execution.status,
    Attempt: attempt && attempt > 0 ? attempt : 'Not available',
    'Model provider': attribution.model.providerKey ?? 'Unknown',
    'Gateway provider': attribution.route.gatewayProviderKey ?? 'Not recorded',
    Route: attribution.route.name ?? 'Not recorded',
    'Harness version': execution.harnessVersion ?? 'Not recorded',
    'Raw model': execution.rawModelIdentifier ?? 'Not recorded',
    Reasoning:
      execution.reasoningEffort ??
      execution.rawReasoningEffort ??
      'Not recorded',
    Started: timestamp(execution.startedAt),
    Finished: timestamp(execution.finishedAt),
    Duration: duration === null ? 'Not available' : `${duration} seconds`,
    'Exit code': execution.exitCode ?? 'Not recorded',
    'Termination reason': execution.terminationReason ?? 'Not recorded',
    Accepted: execution.accepted ? 'Yes' : 'No',
    'Accepted at': timestamp(execution.acceptedAt),
    'Accepted by':
      execution.acceptedByUserId ??
      execution.acceptedByExecutionId ??
      'Not recorded',
  }
  return (
    <div className="mt-5 space-y-8">
      <ExecutionAttribution execution={execution} />
      <nav
        className="flex flex-wrap gap-4 text-sm"
        aria-label="Execution context"
      >
        <Link className="underline" href={`/delivery/runs/${execution.runId}`}>
          Open Delivery run
        </Link>
        {issue.data && 'identifier' in issue.data ? (
          <Link className="underline" href={`/issues/${issue.data.identifier}`}>
            {issue.data.identifier}
          </Link>
        ) : null}
      </nav>
      {run.error ? (
        <AppError
          title="Run context unavailable"
          error={run.error}
          variant="banner"
        />
      ) : null}
      {issue.error ? (
        <AppError
          title="Issue context unavailable"
          error={issue.error}
          variant="banner"
        />
      ) : null}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        {Object.entries(facts).map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Orchestration</h2>
        {executions.error ? (
          <AppError
            title="Related executions unavailable"
            error={executions.error}
            variant="banner"
          />
        ) : (
          <>
            {execution.parentExecutionId ? (
              <Link
                className="text-sm underline"
                href={`/delivery/executions/${execution.parentExecutionId}`}
              >
                Parent execution
              </Link>
            ) : (
              <p className="text-sm">Root execution</p>
            )}
            <ul className="space-y-3">
              {executions.data.data
                .filter(
                  (candidate) => candidate.parentExecutionId === execution.id
                )
                .map((child) => (
                  <li key={child.id}>
                    <Link
                      className="block underline"
                      href={`/delivery/executions/${child.id}`}
                    >
                      <ExecutionAttribution execution={child} />
                    </Link>
                    <p className="text-sm">{child.status}</p>
                  </li>
                ))}
            </ul>
          </>
        )}
      </section>
      <section id="assignment" className="space-y-3">
        <h2 className="text-lg font-semibold">Assignment</h2>
        {step?.error ? (
          <AppError
            title="Step unavailable"
            error={step.error}
            variant="banner"
          />
        ) : step?.data ? (
          <div>
            <h3 className="font-medium">{step.data.title}</h3>
            <Markdown content={step.data.descriptionMarkdown} />
          </div>
        ) : (
          <p className="text-sm">No step assigned.</p>
        )}
        {brief?.error ? (
          <AppError
            title="Brief unavailable"
            error={brief.error}
            variant="banner"
          />
        ) : brief?.data ? (
          <details>
            <summary>{brief.data.title}</summary>
            <Markdown content={brief.data.bodyMarkdown} />
          </details>
        ) : (
          <p className="text-sm">No brief assigned.</p>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Report history</h2>
        {reports.error ? (
          <AppError
            title="Reports unavailable"
            error={reports.error}
            variant="banner"
          />
        ) : (
          <>
            <ul className="space-y-3">
              {reports.data.data.map((report) => (
                <li key={report.id}>
                  <Link
                    className="font-medium underline"
                    href={`/reports/delivery/${report.id}`}
                  >
                    {report.title}
                  </Link>
                  <p className="text-sm">
                    #{report.sequence} · {report.kind} · {report.status} ·{' '}
                    {report.outcome ?? 'Outcome unknown'}
                  </p>
                  <p className="text-sm">{report.summary}</p>
                </li>
              ))}
            </ul>
            {!reports.data.data.length ? (
              <p className="text-sm">No reports on this page.</p>
            ) : null}
            <nav
              className="flex gap-4 text-sm"
              aria-label="Execution report pagination"
            >
              {query.reportCursor ? (
                <Link
                  className="underline"
                  href={`/delivery/executions/${execution.id}`}
                >
                  Newest reports
                </Link>
              ) : null}
              {reports.data.has_more && reports.data.data.at(-1) ? (
                <Link
                  className="underline"
                  href={`/delivery/executions/${execution.id}?reportCursor=${encodeURIComponent(reports.data.data.at(-1)!.id)}`}
                >
                  Older reports
                </Link>
              ) : null}
            </nav>
          </>
        )}
      </section>
      <section id="verification" className="space-y-3">
        <h2 className="text-lg font-semibold">Independent verification</h2>
        {checks.error ? (
          <AppError
            title="Verification unavailable"
            error={checks.error}
            variant="banner"
          />
        ) : (
          <ul className="space-y-3">
            {checks.data.data
              .filter((check) => check.executionId === execution.id)
              .map((check) => (
                <li key={check.id}>
                  <p className="text-sm font-medium">
                    {check.name} · {check.status}
                  </p>
                  <code className="block overflow-x-auto text-xs">
                    {check.command}
                  </code>
                  <p className="text-sm">{check.summary}</p>
                </li>
              ))}
          </ul>
        )}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Development evidence</h2>
        {run.data ? (
          <RunDevelopmentPanel
            detail={{
              run: run.data,
              development: development.error
                ? development
                : {
                    ...development,
                    data: {
                      ...development.data,
                      data: development.data.data.filter(
                        (link) => link.agentExecutionId === execution.id
                      ),
                    },
                  },
              executions,
            }}
          />
        ) : (
          <p className="text-sm">Run context unavailable.</p>
        )}
      </section>
    </div>
  )
}

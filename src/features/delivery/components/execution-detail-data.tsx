import Link from 'next/link'
import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'
import { Markdown } from '@/components/ui/components/markdown'
import { ExecutionReviewSection } from '@/features/reviews/execution-review-section'
import { loadExecutionDetail } from '../lib/load-execution-detail.js'
import { resolveExecutionAttribution } from '../lib/execution-attribution.js'
import { ExecutionAttribution } from './execution-attribution.js'
import { ExecutionRuntimeSnapshot } from './execution-runtime-snapshot.js'
import { RunDevelopmentPanel } from './run-detail-panels.js'
import { SectionHeading } from '@/components/patterns/section'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'

function timestamp(value: number | null) {
  return value === null ? 'Not recorded' : new Date(value * 1000).toISOString()
}

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

function SectionTitle({ title }: { title: string }) {
  return <SectionHeading title={title} />
}

export async function ExecutionDetailData({
  orgId,
  canReview,
  params,
  searchParams,
}: {
  orgId: string
  canReview: boolean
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
      <Callout
        tone="negative"
        role="alert"
        label="Execution could not be loaded"
      >
        {result.error.message}
      </Callout>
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
    'Controller harness': execution.controllerHarnessKey ?? 'None',
    'Raw model': execution.rawModelIdentifier ?? 'Not recorded',
    'Canonical model': execution.canonicalModelKey ?? 'Not recorded',
    Reasoning:
      execution.reasoningCanonical ??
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
    <div className="flex flex-col gap-6">
      <ExecutionAttribution execution={execution} />
      <nav
        className="text-fg text-small flex flex-wrap gap-4"
        aria-label="Execution context"
      >
        <Link className={linkClass} href={`/runs/${execution.runId}`}>
          Open Run
        </Link>
        {issue.data && 'identifier' in issue.data ? (
          <Link className={linkClass} href={`/issues/${issue.data.identifier}`}>
            {issue.data.identifier}
          </Link>
        ) : null}
      </nav>
      {run.error ? (
        <Callout tone="negative" role="alert" label="Run context unavailable">
          {run.error.message}
        </Callout>
      ) : null}
      {issue.error ? (
        <Callout tone="negative" role="alert" label="Issue context unavailable">
          {issue.error.message}
        </Callout>
      ) : null}
      <section aria-label="Execution facts" className="min-w-0">
        <Card>
          <CardContent>
            <dl className="grid gap-x-8 sm:grid-cols-2">
              {Object.entries(facts).map(([label, value]) => (
                <div
                  key={label}
                  className="border-line flex min-h-[34px] items-baseline justify-between gap-3 border-b py-2"
                >
                  <dt className="text-fg-muted text-caption shrink-0">
                    {label}
                  </dt>
                  <dd className="text-fg min-w-0 text-right text-xs font-medium break-words">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </section>
      <section aria-label="Runtime configuration" className="min-w-0">
        <Card>
          <CardContent>
            <SectionTitle title="Runtime configuration" />
            <ExecutionRuntimeSnapshot
              configuration={execution.runtimeConfiguration}
            />
          </CardContent>
        </Card>
      </section>
      <section className="flex flex-col gap-3">
        <Card>
          <CardContent>
            <SectionTitle title="Orchestration" />
            {executions.error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Related executions unavailable"
              >
                {executions.error.message}
              </Callout>
            ) : (
              <>
                {execution.parentExecutionId ? (
                  <Link
                    className={`${linkClass} text-small`}
                    href={`/runs/executions/${execution.parentExecutionId}`}
                  >
                    Parent execution
                  </Link>
                ) : (
                  <p className="text-fg text-small">Root execution</p>
                )}
                <ul className="flex flex-col gap-3">
                  {executions.data.data
                    .filter(
                      (candidate) =>
                        candidate.parentExecutionId === execution.id
                    )
                    .map((child) => (
                      <li key={child.id}>
                        <Link
                          className={`${linkClass} block`}
                          href={`/runs/executions/${child.id}`}
                        >
                          <ExecutionAttribution execution={child} />
                        </Link>
                        <p className="text-fg-muted text-small">
                          {child.status}
                        </p>
                      </li>
                    ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>
      </section>
      <section id="assignment" className="flex flex-col gap-3">
        <Card>
          <CardContent>
            <SectionTitle title="Assignment" />
            {step?.error ? (
              <Callout tone="negative" role="alert" label="Step unavailable">
                {step.error.message}
              </Callout>
            ) : step?.data ? (
              <div>
                <h3 className="text-fg font-medium">{step.data.title}</h3>
                <Markdown content={step.data.descriptionMarkdown} />
              </div>
            ) : (
              <p className="text-fg text-small">No step assigned.</p>
            )}
            {brief?.error ? (
              <Callout tone="negative" role="alert" label="Brief unavailable">
                {brief.error.message}
              </Callout>
            ) : brief?.data ? (
              <details>
                <summary className="text-fg text-small cursor-pointer">
                  {brief.data.title}
                </summary>
                <Markdown content={brief.data.bodyMarkdown} />
              </details>
            ) : (
              <p className="text-fg text-small">No brief assigned.</p>
            )}
          </CardContent>
        </Card>
      </section>
      <section id="review" className="flex flex-col gap-3">
        <Card>
          <CardContent>
            <SectionTitle title="Review" />
            <ExecutionReviewSection
              orgId={orgId}
              executionId={execution.id}
              canWrite={canReview}
            />
          </CardContent>
        </Card>
      </section>
      <section className="flex flex-col gap-3">
        <Card>
          <CardContent>
            <SectionTitle title="Report history" />
            {reports.error ? (
              <Callout tone="negative" role="alert" label="Reports unavailable">
                {reports.error.message}
              </Callout>
            ) : (
              <>
                <ul className="flex flex-col gap-3">
                  {reports.data.data.map((report) => (
                    <li key={report.id}>
                      <Link
                        className={`${linkClass} text-fg font-medium`}
                        href={`/reports/runs/${report.id}`}
                      >
                        {report.title}
                      </Link>
                      <p className="text-fg-muted text-small">
                        #{report.sequence} · {report.kind} · {report.status} ·{' '}
                        {report.result ?? 'Result unknown'}
                      </p>
                      <p className="text-fg text-small">{report.summary}</p>
                    </li>
                  ))}
                </ul>
                {!reports.data.data.length ? (
                  <p className="text-fg text-small">No reports on this page.</p>
                ) : null}
                <nav
                  className="text-small flex gap-4"
                  aria-label="Execution report pagination"
                >
                  {query.reportCursor ? (
                    <Link
                      className={linkClass}
                      href={`/runs/executions/${execution.id}`}
                    >
                      Newest reports
                    </Link>
                  ) : null}
                  {reports.data.has_more && reports.data.data.at(-1) ? (
                    <Link
                      className={linkClass}
                      href={`/runs/executions/${execution.id}?reportCursor=${encodeURIComponent(reports.data.data.at(-1)!.id)}`}
                    >
                      Older reports
                    </Link>
                  ) : null}
                </nav>
              </>
            )}
          </CardContent>
        </Card>
      </section>
      <section id="verification" className="flex flex-col gap-3">
        <Card>
          <CardContent>
            <SectionTitle title="Independent verification" />
            {checks.error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Verification unavailable"
              >
                {checks.error.message}
              </Callout>
            ) : (
              <ul className="flex flex-col gap-3">
                {checks.data.data
                  .filter((check) => check.executionId === execution.id)
                  .map((check) => (
                    <li key={check.id}>
                      <p className="text-fg text-small font-medium">
                        {check.name} · {check.status}
                      </p>
                      <code className="text-fg text-caption block overflow-x-auto">
                        {check.command}
                      </code>
                      <p className="text-fg text-small">{check.summary}</p>
                    </li>
                  ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
      <section className="flex flex-col gap-3">
        <Card>
          <CardContent>
            <SectionTitle title="Development evidence" />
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
                            (link) => link.executionId === execution.id
                          ),
                        },
                      },
                  executions,
                }}
              />
            ) : (
              <p className="text-fg text-small">Run context unavailable.</p>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

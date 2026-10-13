import Link from 'next/link'
import { nowUnixSeconds } from '@876/core/timestamps'
import { Markdown } from '@876/ui/markdown'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { loadExecutionDetail } from '../lib/load-execution-detail'
import { resolveExecutionAttribution } from '../lib/execution-attribution'
import { ExecutionAttribution } from './execution-attribution'
import { ExecutionRuntimeSnapshot } from './execution-runtime-snapshot'
import { RunDevelopmentPanel } from './run-detail-panels'

function timestamp(value: number | null) {
  return value === null ? 'Not recorded' : new Date(value * 1000).toISOString()
}

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

function SectionTitle({ title }: { title: string }) {
  return <ProjectsSectionHeading title={title} />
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
      <ProjectsNotice
        title="Execution could not be loaded"
        description={result.error.message}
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
        className="text-fg flex flex-wrap gap-4 text-[12.5px]"
        aria-label="Execution context"
      >
        <Link className={linkClass} href={`/delivery/runs/${execution.runId}`}>
          Open Delivery run
        </Link>
        {issue.data && 'identifier' in issue.data ? (
          <Link className={linkClass} href={`/issues/${issue.data.identifier}`}>
            {issue.data.identifier}
          </Link>
        ) : null}
      </nav>
      {run.error ? (
        <ProjectsNotice
          title="Run context unavailable"
          description={run.error.message}
        />
      ) : null}
      {issue.error ? (
        <ProjectsNotice
          title="Issue context unavailable"
          description={issue.error.message}
        />
      ) : null}
      <section aria-label="Execution facts" className="min-w-0">
        <ProjectsCard>
          <dl className="grid gap-x-8 sm:grid-cols-2">
            {Object.entries(facts).map(([label, value]) => (
              <div
                key={label}
                className="border-line flex min-h-[34px] items-baseline justify-between gap-3 border-b py-2"
              >
                <dt className="text-fg-muted shrink-0 text-[11.5px]">
                  {label}
                </dt>
                <dd className="text-fg min-w-0 text-right text-xs font-medium break-words">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </ProjectsCard>
      </section>
      <section aria-label="Runtime configuration" className="min-w-0">
        <ProjectsCard>
          <SectionTitle title="Runtime configuration" />
          <ExecutionRuntimeSnapshot
            configuration={execution.runtimeConfiguration}
          />
        </ProjectsCard>
      </section>
      <section className="flex flex-col gap-3">
        <ProjectsCard>
          <SectionTitle title="Orchestration" />
          {executions.error ? (
            <ProjectsNotice
              title="Related executions unavailable"
              description={executions.error.message}
            />
          ) : (
            <>
              {execution.parentExecutionId ? (
                <Link
                  className={`${linkClass} text-[12.5px]`}
                  href={`/delivery/executions/${execution.parentExecutionId}`}
                >
                  Parent execution
                </Link>
              ) : (
                <p className="text-fg text-[12.5px]">Root execution</p>
              )}
              <ul className="flex flex-col gap-3">
                {executions.data.data
                  .filter(
                    (candidate) => candidate.parentExecutionId === execution.id
                  )
                  .map((child) => (
                    <li key={child.id}>
                      <Link
                        className={`${linkClass} block`}
                        href={`/delivery/executions/${child.id}`}
                      >
                        <ExecutionAttribution execution={child} />
                      </Link>
                      <p className="text-fg-muted text-[12.5px]">
                        {child.status}
                      </p>
                    </li>
                  ))}
              </ul>
            </>
          )}
        </ProjectsCard>
      </section>
      <section id="assignment" className="flex flex-col gap-3">
        <ProjectsCard>
          <SectionTitle title="Assignment" />
          {step?.error ? (
            <ProjectsNotice
              title="Step unavailable"
              description={step.error.message}
            />
          ) : step?.data ? (
            <div>
              <h3 className="text-fg font-medium">{step.data.title}</h3>
              <Markdown content={step.data.descriptionMarkdown} />
            </div>
          ) : (
            <p className="text-fg text-[12.5px]">No step assigned.</p>
          )}
          {brief?.error ? (
            <ProjectsNotice
              title="Brief unavailable"
              description={brief.error.message}
            />
          ) : brief?.data ? (
            <details>
              <summary className="text-fg cursor-pointer text-[12.5px]">
                {brief.data.title}
              </summary>
              <Markdown content={brief.data.bodyMarkdown} />
            </details>
          ) : (
            <p className="text-fg text-[12.5px]">No brief assigned.</p>
          )}
        </ProjectsCard>
      </section>
      <section className="flex flex-col gap-3">
        <ProjectsCard>
          <SectionTitle title="Report history" />
          {reports.error ? (
            <ProjectsNotice
              title="Reports unavailable"
              description={reports.error.message}
            />
          ) : (
            <>
              <ul className="flex flex-col gap-3">
                {reports.data.data.map((report) => (
                  <li key={report.id}>
                    <Link
                      className={`${linkClass} text-fg font-medium`}
                      href={`/reports/delivery/${report.id}`}
                    >
                      {report.title}
                    </Link>
                    <p className="text-fg-muted text-[12.5px]">
                      #{report.sequence} · {report.kind} · {report.status} ·{' '}
                      {report.result ?? 'Result unknown'}
                    </p>
                    <p className="text-fg text-[12.5px]">{report.summary}</p>
                  </li>
                ))}
              </ul>
              {!reports.data.data.length ? (
                <p className="text-fg text-[12.5px]">
                  No reports on this page.
                </p>
              ) : null}
              <nav
                className="flex gap-4 text-[12.5px]"
                aria-label="Execution report pagination"
              >
                {query.reportCursor ? (
                  <Link
                    className={linkClass}
                    href={`/delivery/executions/${execution.id}`}
                  >
                    Newest reports
                  </Link>
                ) : null}
                {reports.data.has_more && reports.data.data.at(-1) ? (
                  <Link
                    className={linkClass}
                    href={`/delivery/executions/${execution.id}?reportCursor=${encodeURIComponent(reports.data.data.at(-1)!.id)}`}
                  >
                    Older reports
                  </Link>
                ) : null}
              </nav>
            </>
          )}
        </ProjectsCard>
      </section>
      <section id="verification" className="flex flex-col gap-3">
        <ProjectsCard>
          <SectionTitle title="Independent verification" />
          {checks.error ? (
            <ProjectsNotice
              title="Verification unavailable"
              description={checks.error.message}
            />
          ) : (
            <ul className="flex flex-col gap-3">
              {checks.data.data
                .filter((check) => check.executionId === execution.id)
                .map((check) => (
                  <li key={check.id}>
                    <p className="text-fg text-[12.5px] font-medium">
                      {check.name} · {check.status}
                    </p>
                    <code className="text-fg block overflow-x-auto text-[11.5px]">
                      {check.command}
                    </code>
                    <p className="text-fg text-[12.5px]">{check.summary}</p>
                  </li>
                ))}
            </ul>
          )}
        </ProjectsCard>
      </section>
      <section className="flex flex-col gap-3">
        <ProjectsCard>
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
            <p className="text-fg text-[12.5px]">Run context unavailable.</p>
          )}
        </ProjectsCard>
      </section>
    </div>
  )
}

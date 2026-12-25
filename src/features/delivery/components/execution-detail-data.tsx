import Link from 'next/link'
import type { ReactNode } from 'react'
import { nowUnixSeconds } from '@876/projects/shared/core/lib/timestamps'
import type { ExecutionTimelineContract } from '@876/projects/contracts'
import { ModelName } from '@/ai/catalog/model-name'
import { Markdown } from '@/components/ui/components/markdown'
import { ExecutionReviewSection } from '@/features/reviews/execution-review-section'
import {
  loadExecutionDetail,
  loadExecutionTimelineContext,
} from '../lib/load-execution-detail.js'
import { resolveExecutionAttribution } from '../lib/execution-attribution.js'
import { runLabel } from '../lib/run-label'
import { ExecutionAttribution } from './execution-attribution.js'
import { ExecutionEffortDisplay } from './execution-effort-display.js'
import { ExecutionRuntimeSnapshot } from './execution-runtime-snapshot.js'
import { RunDevelopmentPanel } from './run-detail-panels.js'
import { RunTimelineWorkspace } from './timeline/run-timeline-workspace.js'
import { TimelineHeader } from './timeline/timeline-header.js'
import {
  buildUsageBreakdown,
  formatTimelineDuration,
  formatTimestampUtc,
} from './timeline/timeline-model.js'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import { FactList, FactRow } from '@/design-system/data/fact-row'
import { Badge } from '@/design-system/primitives/badge'
import { buttonVariants } from '@/design-system/primitives/button'

const linkClass =
  'text-accent-fg rounded-sm underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-(--console-focus) focus-visible:outline-none'

function capitalizeRole(role: string | null | undefined): string {
  const raw = (role ?? 'agent').replaceAll('-', ' ').replaceAll('_', ' ')
  return raw.replace(/^\w/, (c) => c.toUpperCase())
}

export async function ExecutionDetailData({
  orgId,
  canReview,
  canDecide = false,
  params,
  searchParams,
}: {
  orgId: string
  canReview: boolean
  canDecide?: boolean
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
      <div className="flex flex-col gap-4">
        <TimelineHeader
          breadcrumbs={[{ label: 'Runs', href: '/runs' }]}
          title="Agent execution"
          status="failed"
          recordId={executionId}
          startedAt={null}
        />
        <Callout
          tone="negative"
          role="alert"
          label="Execution could not be loaded"
        >
          {result.error.message}
        </Callout>
      </div>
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

  const now = nowUnixSeconds()
  const timelineContext = await loadExecutionTimelineContext(
    orgId,
    execution.runId,
    execution.id,
    run.data ?? null,
    now
  )

  const attribution = resolveExecutionAttribution(execution)
  const runExecutions = executions.data?.data ?? []
  const timelineExecutions = runExecutions.some((e) => e.id === execution.id)
    ? runExecutions
    : [execution, ...runExecutions]

  const siblings = runExecutions
    .filter((candidate) => candidate.briefId === execution.briefId)
    .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
  const attempt =
    execution.briefId && siblings.length > 0
      ? siblings.findIndex((candidate) => candidate.id === execution.id) + 1
      : null
  const duration =
    execution.startedAt === null
      ? null
      : Math.max(0, (execution.finishedAt ?? now) - execution.startedAt)

  const initialRuntimeTimelines: Record<string, ExecutionTimelineContract> =
    timelineContext.runtimeTimeline &&
    !timelineContext.runtimeTimeline.error &&
    timelineContext.runtimeTimeline.data
      ? { [execution.id]: timelineContext.runtimeTimeline.data }
      : {}

  const taskRollups =
    timelineContext.taskRollups && !timelineContext.taskRollups.error
      ? timelineContext.taskRollups.data
      : []
  const usageSummary =
    timelineContext.usageSummary && !timelineContext.usageSummary.error
      ? timelineContext.usageSummary.data
      : null

  const headerUsage = buildUsageBreakdown({
    selectedLane: {
      id: execution.id,
      execution,
      parentExecutionId: execution.parentExecutionId,
      name: brief?.data?.title ?? capitalizeRole(execution.role),
      roleLabel: capitalizeRole(execution.role),
      harnessName: attribution.harness.name,
      harnessIconKey: attribution.harness.iconKey,
      modelName: attribution.model.name,
      modelIconKey: attribution.model.iconKey,
      reasoningEffort: attribution.reasoningEffort,
      routeName: attribution.route.name,
      tone: 'blue',
      status: execution.status,
      isLive: execution.finishedAt === null,
      startAt: execution.startedAt,
      endAt: execution.finishedAt,
      durationSeconds: duration,
      bars: [],
      tokensIn: null,
      tokensOut: null,
      tokensCached: null,
      totalTokens: null,
      costUsd: null,
    },
    runtimeTimeline: initialRuntimeTimelines[execution.id] ?? null,
    taskRollups,
    usageSummary,
  })

  const executionTitle =
    brief?.data?.title ??
    step?.data?.title ??
    `${capitalizeRole(execution.role)} · ${attribution.model.name}`

  const runCrumbLabel = run.data
    ? runLabel({
        issueIdentifier:
          issue.data && 'identifier' in issue.data
            ? issue.data.identifier
            : undefined,
        title: run.data.title,
        number: run.data.number,
      })
    : `Run ${execution.runId.slice(0, 8)}`

  const breadcrumbs = [
    { label: 'Runs', href: '/runs' },
    {
      label: runCrumbLabel,
      href: `/runs/${encodeURIComponent(execution.runId)}`,
    },
  ]

  const headerActions = (
    <>
      <Link
        href={`/runs/${encodeURIComponent(execution.runId)}`}
        className={buttonVariants({ variant: 'outline', size: 'sm' })}
      >
        Open Run
      </Link>
      {issue.data && 'identifier' in issue.data ? (
        <Link
          href={`/issues/${encodeURIComponent(issue.data.identifier)}`}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
        >
          {issue.data.identifier}
        </Link>
      ) : null}
    </>
  )

  const triggerNode = brief?.data ? (
    <span>
      Brief:{' '}
      <Link
        href={`/runs/briefs/${encodeURIComponent(brief.data.id)}`}
        className={linkClass}
      >
        {brief.data.title}
      </Link>
    </span>
  ) : step?.data ? (
    <span>Step: {step.data.title}</span>
  ) : (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span>{attribution.harness.name} ·</span>
      <ModelName
        modelKey={execution.canonicalModelKey ?? attribution.model.key}
        rawModelIdentifier={execution.rawModelIdentifier}
        name={attribution.model.name}
        iconKey={attribution.model.iconKey}
        effort={attribution.reasoningEffort}
        size={14}
      />
    </span>
  )

  const facts: Array<{
    label: string
    value: ReactNode
    mono?: boolean
  }> = [
    { label: 'Role', value: capitalizeRole(execution.role) },
    { label: 'Status', value: execution.status },
    {
      label: 'Attempt',
      value: attempt && attempt > 0 ? attempt : 'Not available',
      mono: true,
    },
    {
      label: 'Model provider',
      value: attribution.model.providerKey ?? 'Unknown',
    },
    {
      label: 'Gateway provider',
      value: attribution.route.gatewayProviderKey ?? 'Not recorded',
    },
    { label: 'Route', value: attribution.route.name ?? 'Not recorded' },
    {
      label: 'Harness version',
      value: execution.harnessVersion ?? 'Not recorded',
      mono: true,
    },
    {
      label: 'Controller harness',
      value: execution.controllerHarnessKey ?? 'None',
    },
    {
      label: 'Raw model',
      value: execution.rawModelIdentifier ?? 'Not recorded',
      mono: true,
    },
    {
      label: 'Canonical model',
      value:
        execution.canonicalModelKey || execution.modelKey ? (
          <ModelName
            modelKey={execution.canonicalModelKey ?? execution.modelKey}
            rawModelIdentifier={execution.rawModelIdentifier}
            name={attribution.model.name}
            iconKey={attribution.model.iconKey}
            showEffort={false}
            size={14}
          />
        ) : (
          'Not recorded'
        ),
    },
    {
      label: 'Reasoning',
      value: <ExecutionEffortDisplay execution={execution} />,
    },
    { label: 'Started', value: formatTimestampUtc(execution.startedAt) },
    { label: 'Finished', value: formatTimestampUtc(execution.finishedAt) },
    {
      label: 'Duration',
      value:
        duration === null ? 'Not available' : formatTimelineDuration(duration),
      mono: true,
    },
    {
      label: 'Exit code',
      value: execution.exitCode ?? 'Not recorded',
      mono: true,
    },
    {
      label: 'Termination reason',
      value: execution.terminationReason ?? 'Not recorded',
    },
    { label: 'Accepted', value: execution.accepted ? 'Yes' : 'No' },
    {
      label: 'Accepted at',
      value: formatTimestampUtc(execution.acceptedAt),
    },
    {
      label: 'Accepted by',
      value:
        execution.acceptedByUserId ??
        execution.acceptedByExecutionId ??
        'Not recorded',
      mono: true,
    },
  ]

  const executionChecks = checks.data
    ? checks.data.data.filter((check) => check.executionId === execution.id)
    : []

  const leftColumnExtra = (
    <>
      <section id="assignment" aria-label="Assignment" className="min-w-0">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Assignment
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {step?.error ? (
              <Callout tone="negative" role="alert" label="Step unavailable">
                {step.error.message}
              </Callout>
            ) : step?.data ? (
              <div>
                <h3 className="text-fg text-body font-medium">
                  {step.data.title}
                </h3>
                <Markdown content={step.data.descriptionMarkdown} />
              </div>
            ) : (
              <p className="text-fg-muted text-small">No step assigned.</p>
            )}
            {brief?.error ? (
              <Callout tone="negative" role="alert" label="Brief unavailable">
                {brief.error.message}
              </Callout>
            ) : brief?.data ? (
              <details>
                <summary className="text-fg text-small cursor-pointer font-medium">
                  {brief.data.title}
                </summary>
                <div className="mt-2">
                  <Markdown content={brief.data.bodyMarkdown} />
                </div>
              </details>
            ) : (
              <p className="text-fg-muted text-small">No brief assigned.</p>
            )}
          </CardContent>
        </Card>
      </section>

      <section aria-label="Report history" className="min-w-0">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Report history
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {reports.error ? (
              <Callout tone="negative" role="alert" label="Reports unavailable">
                {reports.error.message}
              </Callout>
            ) : (
              <>
                {reports.data.data.length > 0 ? (
                  <ul className="divide-divider flex flex-col divide-y">
                    {reports.data.data.map((report) => (
                      <li
                        key={report.id}
                        className="py-2.5 first:pt-0 last:pb-0"
                      >
                        <Link
                          className={`${linkClass} text-fg font-medium`}
                          href={`/reports/runs/${report.id}`}
                        >
                          {report.title}
                        </Link>
                        <p className="text-fg-muted text-caption mt-0.5">
                          #{report.sequence} · {report.kind} · {report.status} ·{' '}
                          {report.result ?? 'Result unknown'}
                        </p>
                        <p className="text-fg-body text-small mt-1">
                          {report.summary}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-fg-muted text-small">
                    No reports on this page.
                  </p>
                )}
                {query.reportCursor ||
                (reports.data.has_more && reports.data.data.at(-1)) ? (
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
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      </section>

      <section
        id="verification"
        aria-label="Independent verification"
        className="min-w-0"
      >
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Independent verification
            </CardTitle>
          </CardHeader>
          <CardContent>
            {checks.error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Verification unavailable"
              >
                {checks.error.message}
              </Callout>
            ) : executionChecks.length > 0 ? (
              <ul className="divide-divider flex flex-col divide-y">
                {executionChecks.map((check) => (
                  <li key={check.id} className="py-2.5 first:pt-0 last:pb-0">
                    <p className="text-fg text-small font-medium">
                      {check.name} · {check.status}
                    </p>
                    {check.command ? (
                      <code className="text-fg-body text-caption mt-1 block overflow-x-auto font-mono">
                        {check.command}
                      </code>
                    ) : null}
                    <p className="text-fg-muted text-small mt-1">
                      {check.summary}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-fg-muted text-small">
                No independent checks recorded for this execution.
              </p>
            )}
          </CardContent>
        </Card>
      </section>

      <section id="review" aria-label="Review" className="min-w-0">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Review
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ExecutionReviewSection
              orgId={orgId}
              executionId={execution.id}
              canWrite={canReview}
            />
          </CardContent>
        </Card>
      </section>

      <section aria-label="Development evidence" className="min-w-0">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Development evidence
            </CardTitle>
          </CardHeader>
          <CardContent>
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
              <p className="text-fg-muted text-small">
                Run context unavailable.
              </p>
            )}
          </CardContent>
        </Card>
      </section>
    </>
  )

  const rightColumnExtra = (
    <>
      <section aria-label="Execution facts" className="min-w-0">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Execution facts
            </CardTitle>
          </CardHeader>
          <CardContent>
            <FactList>
              {facts.map((fact) => (
                <FactRow
                  key={fact.label}
                  label={fact.label}
                  value={fact.value}
                  mono={fact.mono}
                />
              ))}
            </FactList>
          </CardContent>
        </Card>
      </section>

      <section aria-label="Runtime configuration" className="min-w-0">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Runtime configuration
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ExecutionRuntimeSnapshot
              configuration={execution.runtimeConfiguration}
              canonicalModelKey={execution.canonicalModelKey}
            />
          </CardContent>
        </Card>
      </section>

      <section aria-label="Orchestration" className="min-w-0">
        <Card>
          <CardHeader>
            <CardTitle role="heading" aria-level={2}>
              Orchestration
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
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
                  <p className="text-fg-muted text-small">Root execution</p>
                )}
                <ul className="flex flex-col gap-3">
                  {executions.data.data
                    .filter(
                      (candidate) =>
                        candidate.parentExecutionId === execution.id
                    )
                    .map((child) => (
                      <li key={child.id}>
                        <ExecutionAttribution execution={child} />
                        <p className="text-fg-muted text-caption mt-0.5 flex items-center gap-2">
                          <span>{child.status}</span>
                          <Link
                            className={linkClass}
                            href={`/runs/executions/${child.id}`}
                          >
                            Open execution
                          </Link>
                        </p>
                      </li>
                    ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>
      </section>
    </>
  )

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <TimelineHeader
        breadcrumbs={breadcrumbs}
        title={executionTitle}
        status={execution.status}
        extraBadges={
          execution.accepted ? (
            <Badge variant="pill" tone="positive">
              Accepted
            </Badge>
          ) : undefined
        }
        actions={headerActions}
        recordId={execution.id}
        trigger={triggerNode}
        startedAt={
          execution.externalWork
            ? null
            : (execution.startedAt ?? execution.createdAt)
        }
        durationSeconds={duration}
        agentCount={timelineExecutions.length}
        totalTokens={
          headerUsage.hasUsage &&
          (headerUsage.scope === 'execution' || timelineExecutions.length <= 1)
            ? headerUsage.totalTokens
            : null
        }
        totalCostUsd={
          headerUsage.hasUsage &&
          (headerUsage.scope === 'execution' || timelineExecutions.length <= 1)
            ? headerUsage.costUsd
            : null
        }
        costCurrency={headerUsage.currency}
        costBasis={headerUsage.costBasis}
      />

      {execution.externalWork ? (
        <Callout tone="neutral" label="Recorded outside Projects">
          {execution.externalWork.model} · Unverified report ·{' '}
          <a
            href={execution.externalWork.pullRequestUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-4"
          >
            Open pull request
          </a>
        </Callout>
      ) : null}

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

      <RunTimelineWorkspace
        run={run.data ?? null}
        executions={timelineExecutions}
        steps={
          timelineContext.steps && !timelineContext.steps.error
            ? timelineContext.steps.data.data
            : step?.data
              ? [step.data]
              : []
        }
        tasks={
          timelineContext.tasks && !timelineContext.tasks.error
            ? timelineContext.tasks.data.data
            : []
        }
        briefs={
          timelineContext.briefs && !timelineContext.briefs.error
            ? timelineContext.briefs.data.data
            : brief?.data
              ? [brief.data]
              : []
        }
        decisions={
          timelineContext.decisions && !timelineContext.decisions.error
            ? timelineContext.decisions.data.data
            : []
        }
        reports={reports.data?.data ?? []}
        checks={checks.data?.data ?? []}
        taskRollups={taskRollups}
        initialRuntimeTimelines={initialRuntimeTimelines}
        usageSummary={usageSummary}
        now={now}
        initialExecutionId={execution.id}
        currentExecutionId={execution.id}
        canDecide={canDecide}
        leftColumnExtra={leftColumnExtra}
        rightColumnExtra={rightColumnExtra}
      />
    </div>
  )
}

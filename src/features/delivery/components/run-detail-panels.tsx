import Link from 'next/link'
import {
  PhaseTimeline,
  type TimelineState,
} from '@/design-system/data/phase-timeline'
import type { ReactNode } from 'react'
import { cn } from '../../../lib/utils.js'
import type { Result } from '@876/projects/contracts'
import type { TrackingHealthResult } from '@876/projects/contracts'
import { Markdown } from '@/components/ui/components/markdown'
import { CheckCircle, Clock, Minus } from '@/components/ui/icons'
import type {
  DeliveryRunDetail,
  DeliveryRunQuery,
} from '@/types/delivery-run-detail'
import { Badge } from '@/design-system/primitives/badge'
import { termLabel } from '@876/projects/vocabulary'
import { ActivityTimeline } from './activity-timeline.js'
import { ExecutionTree } from './execution-tree.js'
import { VerificationSummary } from './run-summary.js'
import { BriefSizeBadge } from '../brief-size-badge.js'
import { runLabel } from '../lib/run-label'
import { RunTimelineWorkspace } from './timeline/run-timeline-workspace.js'
import { TimelineHeader } from './timeline/timeline-header.js'
import {
  formatTimelineDuration,
  formatTimestampUtc,
  summarizeUsageTotals,
} from './timeline/timeline-model.js'
import { EntityChip } from '@/components/patterns/entity-chip'
import { UNKNOWN_PERSON } from '@/lib/people/display'
import { FactList, FactRow } from '@/design-system/data/fact-row'
import {
  TracesToSection,
  type TraceLinkItem,
} from '@/features/projects/traces/traces-to-section'
import { Callout } from '@/design-system/data/callout'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'

export const DELIVERY_RUN_SECTIONS = [
  'Overview',
  'Plan',
  'Steps',
  'Tasks',
  'Orchestration',
  'Briefs',
  'Reports',
  'Decisions',
  'Verification',
  'Development',
  'Runtime',
  'Activity',
  'Transcripts & traces',
] as const

const RUN_SECTION_GROUPS = [
  { key: 'overview', label: 'Overview', sections: ['overview'] },
  { key: 'work', label: 'Work', sections: ['plan', 'steps', 'tasks'] },
  { key: 'agents', label: 'Agents', sections: ['orchestration', 'briefs'] },
  {
    key: 'evidence',
    label: 'Evidence',
    sections: ['reports', 'verification', 'decisions'],
  },
  {
    key: 'more',
    label: 'More',
    sections: ['development', 'runtime', 'activity', 'transcripts'],
  },
] as const

const linkClass =
  'focus-visible:outline-info -mx-1 rounded-md px-1 hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2'

/** Server-only result boundary: expected errors remain local to their section. */
function ResultRegion<T>({
  result,
  title,
  children,
}: {
  result: Result<T>
  title: string
  children: (data: T) => ReactNode
}) {
  if (result.error)
    return (
      <Callout tone="negative" role="alert" label={title}>
        {result.error.message}
      </Callout>
    )
  return children(result.data)
}

function pageHref(
  runId: string,
  query: DeliveryRunQuery,
  section: string,
  cursor?: string
) {
  const params = new URLSearchParams()
  params.set('section', section)
  if (query.issueRef) params.set('issueRef', query.issueRef)
  if (query.reportCursor) params.set('reportCursor', query.reportCursor)
  if (query.activityCursor) params.set('activityCursor', query.activityCursor)
  if (section === 'plan' && query.readPlan === 'true')
    params.set('readPlan', 'true')
  const key = section === 'reports' ? 'reportCursor' : 'activityCursor'
  if (cursor) params.set(key, cursor)
  else params.delete(key)
  return `/runs/${encodeURIComponent(runId)}?${params.toString()}#${section}`
}

function safeDevelopmentUrl(url: string) {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
      ? url
      : null
  } catch {
    return null
  }
}

export function RunOverviewPanel({
  detail,
  trackingHealth = null,
  now,
  userLabels = {},
  canDecide = false,
}: {
  detail: Pick<
    DeliveryRunDetail,
    | 'run'
    | 'issue'
    | 'project'
    | 'executions'
    | 'checks'
    | 'criteria'
    | 'reports'
  > &
    Partial<
      Pick<
        DeliveryRunDetail,
        | 'steps'
        | 'tasks'
        | 'briefs'
        | 'decisions'
        | 'taskRollups'
        | 'usageSummary'
      >
    >
  trackingHealth?: TrackingHealthResult | null
  now: number
  userLabels?: Readonly<Record<string, string>>
  canDecide?: boolean
}) {
  const {
    run,
    issue,
    project,
    executions,
    checks,
    criteria,
    reports,
    steps,
    tasks,
    briefs,
    decisions,
    taskRollups,
    usageSummary,
  } = detail

  const owner =
    (run.createdByUserId ? (userLabels[run.createdByUserId] ?? null) : null) ??
    (run.createdByUserId ? UNKNOWN_PERSON : null)
  const duration =
    run.startedAt === null
      ? null
      : Math.max(0, (run.completedAt ?? now) - run.startedAt)
  const resolvedCriteria = criteria.data?.data
    ? criteria.data.data.filter(
        (c) => c.status === 'passed' || c.status === 'waived'
      ).length
    : null
  const reportCount = reports.data?.data.length ?? null
  const reportsHaveMore = reports.data?.has_more ?? false

  const traceItems: TraceLinkItem[] = [
    ...(issue.data
      ? [
          {
            id: issue.data.id,
            kind: 'issue' as const,
            label: issue.data.identifier,
            meta: issue.data.title,
            href: `/issues/${encodeURIComponent(issue.data.identifier)}`,
          },
        ]
      : []),
    ...(run.planRevisionId
      ? [
          {
            id: run.planRevisionId,
            kind: 'plan' as const,
            label: `Plan rev ${run.planRevisionId.slice(0, 8)}`,
            href: pageHref(run.id, {}, 'plan'),
          },
        ]
      : []),
    ...(checks.data?.data.length
      ? [
          {
            id: `checks:${run.id}`,
            kind: 'verification' as const,
            label: `${checks.data.data.length} ${checks.data.data.length === 1 ? 'check' : 'checks'}`,
            href: pageHref(run.id, {}, 'verification'),
          },
        ]
      : []),
    ...(reports.data?.data.length
      ? [
          {
            id: `reports:${run.id}`,
            kind: 'report' as const,
            label: `${reports.data.data.length} ${reports.data.data.length === 1 ? 'report' : 'reports'}`,
            href: pageHref(run.id, {}, 'reports'),
          },
        ]
      : []),
  ]

  const evidenceErrors = [
    executions.error,
    checks.error,
    criteria.error,
    reports.error,
  ].filter(Boolean)

  const rightColumnExtra = (
    <>
      {issue.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Issue context could not be loaded"
        >
          {issue.error.message}
        </Callout>
      ) : null}

      {project.error ? (
        <Callout
          tone="negative"
          role="alert"
          label="Project context could not be loaded"
        >
          {project.error.message}
        </Callout>
      ) : null}

      {evidenceErrors.map((error, index) => (
        <Callout
          tone="negative"
          role="alert"
          label="Some run evidence is unavailable"
          key={index}
        >
          {error!.message}
        </Callout>
      ))}

      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Run facts
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {issue.data ? (
            <div className="max-w-full">
              <EntityChip href={`/issues/${issue.data.identifier}`}>
                {issue.data.identifier} · {issue.data.title}
              </EntityChip>
            </div>
          ) : null}

          <FactList>
            {project.data ? (
              <FactRow
                label="Project"
                value={
                  <Link
                    href={`/projects/${project.data.slug}`}
                    className="text-accent-fg hover:underline"
                  >
                    {project.data.name}
                  </Link>
                }
              />
            ) : null}
            <FactRow label="Owner" value={owner ?? 'Not recorded'} />
            <FactRow
              label="Executions"
              mono
              value={executions.data?.data.length ?? 'Unavailable'}
            />
            <FactRow
              label="Reports"
              mono
              value={
                reportCount === null
                  ? 'Unavailable'
                  : `${reportCount}${reportsHaveMore ? '+' : ''}`
              }
            />
            <FactRow
              label="Acceptance"
              mono
              value={
                criteria.data?.data && resolvedCriteria !== null
                  ? `${resolvedCriteria} / ${criteria.data.data.length}`
                  : 'Unavailable'
              }
            />
            <FactRow
              label="Base branch"
              value={
                run.baseBranch ? (
                  <EntityChip mono>{run.baseBranch}</EntityChip>
                ) : (
                  <span className="text-fg-muted font-normal">
                    Not recorded
                  </span>
                )
              }
            />
            <FactRow
              label="Working branch"
              value={
                run.workingBranch ? (
                  <EntityChip mono>{run.workingBranch}</EntityChip>
                ) : (
                  <span className="text-fg-muted font-normal">
                    Not recorded
                  </span>
                )
              }
            />
            <FactRow
              label="Duration"
              mono
              value={
                duration === null
                  ? 'Not started'
                  : formatTimelineDuration(duration)
              }
            />
            <FactRow
              label="Started"
              value={
                run.startedAt === null
                  ? 'Not started'
                  : formatTimestampUtc(run.startedAt)
              }
            />
            <FactRow
              label="Completed"
              value={
                run.completedAt === null
                  ? 'Not completed'
                  : formatTimestampUtc(run.completedAt)
              }
            />
          </FactList>

          <div className="border-divider flex flex-col gap-2 border-t pt-3">
            <span className="text-caption text-fg-muted">Verification</span>
            {checks.data ? (
              <VerificationSummary checks={checks.data.data} />
            ) : (
              <span className="text-small text-fg-muted font-medium">
                Unavailable
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {traceItems.length > 0 ? (
        <TracesToSection items={traceItems} title="Traces to" />
      ) : null}

      <RunTrackingHealthPanel trackingHealth={trackingHealth} />
    </>
  )

  return (
    <RunTimelineWorkspace
      run={run}
      executions={executions.data?.data ?? []}
      steps={steps?.data?.data ?? []}
      tasks={tasks?.data?.data ?? []}
      briefs={briefs?.data?.data ?? []}
      decisions={decisions?.data?.data ?? []}
      reports={reports.data?.data ?? []}
      checks={checks.data?.data ?? []}
      taskRollups={taskRollups?.data ?? []}
      usageSummary={usageSummary?.data ?? null}
      now={now}
      canDecide={canDecide}
      rightColumnExtra={rightColumnExtra}
    />
  )
}

const TRACKING_REQUIREMENT_LABELS: Record<string, string> = {
  plan: 'Plan',
  report: 'Reports',
  verification: 'Verification',
  reconciliation: 'Repository reconciliation',
  'software-reconciliation': 'Software knowledge',
  documentation: 'Documentation',
  'stale-reference': 'Software references',
  'development-link': 'Development links',
  'execution-record': 'Execution history',
  tasks: 'Task attempts',
  criteria: 'Acceptance criteria',
  orchestrator: 'Orchestration report',
}

export function RunTrackingHealthPanel({
  trackingHealth,
}: {
  trackingHealth: TrackingHealthResult | null
}) {
  const stepsLabel = termLabel('runStep', { plural: true })
  const tone =
    trackingHealth?.status === 'complete'
      ? 'positive'
      : trackingHealth?.status === 'unavailable'
        ? 'neutral'
        : 'warning'
  return (
    <section aria-label="Tracking health">
      <Card>
        <CardContent>
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 className="text-fg text-heading leading-6 font-medium tracking-[-0.01em]">
              Tracking health
            </h3>
            <Badge variant="dot" tone={tone}>
              {trackingHealth?.status.replaceAll('-', ' ') ?? 'unavailable'}
            </Badge>
          </div>
          {trackingHealth ? (
            <ul className="grid gap-x-5 sm:grid-cols-2">
              {trackingHealth.requirements.map((requirement) => {
                const satisfied = requirement.state === 'satisfied'
                const notRequired = requirement.state === 'not-required'
                return (
                  <li
                    key={requirement.kind}
                    className="border-line flex min-w-0 items-center gap-2 border-b py-1.5 last:border-b-0"
                    title={requirement.reason}
                  >
                    {satisfied ? (
                      <CheckCircle
                        aria-hidden="true"
                        className="text-good size-4 shrink-0"
                      />
                    ) : notRequired ? (
                      <Minus
                        aria-hidden="true"
                        className="text-fg-muted size-4 shrink-0"
                      />
                    ) : (
                      <Clock
                        aria-hidden="true"
                        className="text-warn size-4 shrink-0"
                      />
                    )}
                    <span className="text-fg text-small min-w-0 flex-1 truncate">
                      {requirement.kind === 'steps'
                        ? stepsLabel
                        : (TRACKING_REQUIREMENT_LABELS[requirement.kind] ??
                          requirement.kind)}
                      {!satisfied && !notRequired && requirement.reason ? (
                        <span className="text-fg-muted text-caption block truncate">
                          {requirement.reason}
                        </span>
                      ) : null}
                    </span>
                    <Badge
                      variant="dot"
                      tone={
                        satisfied
                          ? 'positive'
                          : notRequired
                            ? 'neutral'
                            : 'warning'
                      }
                    >
                      {requirement.state}
                    </Badge>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-fg-muted text-caption">
              Projects tracking health could not be loaded.
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  )
}

export function RunPlanPanel({
  detail,
  query = {},
}: {
  detail: Pick<DeliveryRunDetail, 'run' | 'plan'>
  query?: DeliveryRunQuery
}) {
  const { run, plan } = detail
  return (
    <div className="flex flex-col gap-4">
      <ResultRegion result={plan} title="Plan could not be loaded">
        {(data) => (
          <section className="min-w-0">
            <Card>
              <CardContent>
                <div>
                  <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
                    <span className="text-fg font-medium">{data.title}</span>
                    <span className="text-fg-muted text-caption">
                      {data.status} · revision {data.revisionCount}
                    </span>
                  </div>
                  {data.summary ? (
                    <p className="text-fg-muted text-small mt-2">
                      {data.summary}
                    </p>
                  ) : null}
                  {data.bodyMarkdown ? (
                    <div className="mt-3 max-w-full min-w-0">
                      <Markdown content={data.bodyMarkdown} />
                    </div>
                  ) : (
                    <p className="text-fg-muted text-small mt-2">
                      Plan content loads when you open it.
                    </p>
                  )}
                  <Link
                    href={pageHref(
                      run.id,
                      data.bodyMarkdown
                        ? { ...query, readPlan: undefined }
                        : { ...query, readPlan: 'true' },
                      'plan'
                    )}
                    className="text-info text-small mt-2 inline-flex min-h-11 items-center font-medium hover:underline"
                  >
                    {data.bodyMarkdown ? 'Close plan' : 'Read plan'}
                  </Link>
                </div>
              </CardContent>
            </Card>
          </section>
        )}
      </ResultRegion>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={2}>
            Run targets
          </CardTitle>
        </CardHeader>
        <CardContent>
          {run.targets.length ? (
            <ul className="text-fg text-small list-disc space-y-1 pl-5">
              {run.targets.map((target) => (
                <li key={target} className="font-mono break-words">
                  {target}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-fg-muted text-small">No targets recorded.</p>
          )}
          <p className="text-fg-muted text-small mt-3">
            Goals, implementation tasks, briefs and decisions track execution
            under this issue-owned plan.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

const stepTimelineState = (status: string): TimelineState =>
  status === 'completed'
    ? 'completed'
    : status === 'running'
      ? 'current'
      : status === 'blocked'
        ? 'blocked'
        : status === 'held'
          ? 'held'
          : status === 'canceled'
            ? 'stopped'
            : 'upcoming'

export function RunStepsPanel({
  detail,
}: {
  detail: Pick<DeliveryRunDetail, 'steps'>
}) {
  const { steps } = detail
  return (
    <div className="flex flex-col gap-4">
      <ResultRegion result={steps} title="Steps could not be loaded">
        {(data) =>
          data.data.length ? (
            <PhaseTimeline
              label="Steps"
              compact
              items={data.data.map((step) => ({
                id: step.id,
                state: stepTimelineState(step.status),
                title: (
                  <h3 className="font-[inherit]">
                    {step.position + 1}. {step.title}
                  </h3>
                ),
                children:
                  step.descriptionMarkdown ||
                  (step.kind === 'group' && step.objectiveMarkdown) ||
                  step.completionCriteria?.length ? (
                    <div className="flex flex-col gap-2">
                      {step.kind === 'group' && step.objectiveMarkdown ? (
                        <Markdown content={step.objectiveMarkdown} />
                      ) : null}
                      <Markdown content={step.descriptionMarkdown} />
                      {step.completionCriteria?.length ? (
                        <ul className="text-fg text-small list-disc space-y-1 pl-5">
                          {step.completionCriteria.map((criterion) => (
                            <li key={criterion}>{criterion}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ) : undefined,
              }))}
            />
          ) : (
            <p className="text-fg-muted text-small">No steps recorded.</p>
          )
        }
      </ResultRegion>
    </div>
  )
}

export function RunTasksPanel({
  detail,
}: {
  detail: Pick<DeliveryRunDetail, 'tasks'>
}) {
  return (
    <ResultRegion
      result={detail.tasks}
      title="Implementation tasks could not be loaded"
    >
      {(data) =>
        data.data.length ? (
          <ul className="flex flex-col gap-3">
            {data.data.map((task) => (
              <li key={task.id} id={`task-${task.id}`}>
                <Card>
                  <CardContent>
                    <div className="text-fg font-medium">
                      {task.key ? `${task.key} · ` : ''}
                      {task.title}{' '}
                      <span className="text-fg-muted text-small font-normal">
                        · {task.runAttempt?.status ?? task.status}
                      </span>
                    </div>
                    {task.description ? (
                      <p className="text-fg-muted text-small mt-1">
                        {task.description}
                      </p>
                    ) : null}
                    {task.blockingReason ? (
                      <p className="text-fg text-small mt-1">
                        Blocked: {task.blockingReason}
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-small">
            No implementation tasks recorded.
          </p>
        )
      }
    </ResultRegion>
  )
}

export function RunOrchestrationPanel({
  detail,
  now,
  query,
}: {
  detail: Pick<DeliveryRunDetail, 'executions' | 'reports' | 'checks'>
  now: number
  query: DeliveryRunQuery
}) {
  const { executions, reports, checks } = detail
  return (
    <div className="flex flex-col gap-4">
      <ResultRegion result={executions} title="Executions could not be loaded">
        {(data) => (
          <div className="flex flex-col gap-3">
            {reports.error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Report status unavailable"
              >
                {reports.error.message}
              </Callout>
            ) : null}
            {checks.error ? (
              <Callout
                tone="negative"
                role="alert"
                label="Verification unavailable"
              >
                {checks.error.message}
              </Callout>
            ) : null}
            <Card>
              <CardContent>
                <ExecutionTree
                  executions={data.data}
                  reports={reports.data?.data ?? []}
                  checks={checks.data?.data ?? []}
                  now={now}
                  reportsComplete={
                    !!reports.data &&
                    !reports.data.has_more &&
                    !query.reportCursor
                  }
                  checksComplete={!!checks.data}
                />
              </CardContent>
            </Card>
          </div>
        )}
      </ResultRegion>
    </div>
  )
}

export function RunBriefsPanel({
  detail,
}: {
  detail: Pick<DeliveryRunDetail, 'briefs'>
}) {
  const { briefs } = detail
  return (
    <div className="flex flex-col gap-4">
      <ResultRegion result={briefs} title="Briefs could not be loaded">
        {(data) =>
          data.data.length ? (
            <div className="flex flex-col gap-4">
              {data.data.map((brief) => (
                <Card key={brief.id}>
                  <CardContent>
                    <details>
                      <summary className="text-fg text-small flex cursor-pointer items-center gap-2 font-medium">
                        <BriefSizeBadge size={brief.size} />
                        <span>
                          {brief.title} · {brief.status}
                        </span>
                      </summary>
                      <Markdown content={brief.bodyMarkdown} />
                    </details>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <p className="text-fg-muted text-small">No briefs recorded.</p>
          )
        }
      </ResultRegion>
    </div>
  )
}

export function RunReportsPanel({
  detail,
  query,
}: {
  detail: Pick<DeliveryRunDetail, 'run' | 'reports'>
  query: DeliveryRunQuery
}) {
  const { run, reports } = detail
  return (
    <div className="flex flex-col gap-4">
      <ResultRegion result={reports} title="Reports could not be loaded">
        {(data) => (
          <div className="flex flex-col gap-4">
            {data.data.length ? (
              <ul className="flex flex-col gap-3">
                {data.data.map((report) => (
                  <li key={report.id}>
                    <Card>
                      <CardContent>
                        <Link
                          href={`/reports/runs/${report.id}`}
                          className={`${linkClass} text-fg font-medium`}
                        >
                          {report.title}
                        </Link>
                        <p className="text-fg-muted text-small">
                          {report.kind} · {report.status} ·{' '}
                          {report.result ?? 'Result unknown'} · #
                          {report.sequence}
                        </p>
                        <p className="text-fg text-small">{report.summary}</p>
                      </CardContent>
                    </Card>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-fg-muted text-small">
                No reports on this page.
              </p>
            )}
            <nav
              aria-label="Report pagination"
              className="text-small flex gap-4"
            >
              {query.reportCursor ? (
                <Link
                  className={linkClass}
                  href={pageHref(run.id, query, 'reports')}
                >
                  Newest reports
                </Link>
              ) : null}
              {data.has_more && data.data.length ? (
                <Link
                  className={linkClass}
                  href={pageHref(
                    run.id,
                    query,
                    'reports',
                    data.data[data.data.length - 1]!.id
                  )}
                >
                  Older reports
                </Link>
              ) : null}
            </nav>
          </div>
        )}
      </ResultRegion>
    </div>
  )
}

export function RunDecisionsPanel({
  detail,
}: {
  detail: Pick<DeliveryRunDetail, 'decisions'>
}) {
  const { decisions } = detail
  return (
    <div className="flex flex-col gap-4">
      <ResultRegion result={decisions} title="Decisions could not be loaded">
        {(data) =>
          data.data.length ? (
            <div className="flex flex-col gap-4">
              {data.data.map((decision) => (
                <Card key={decision.id}>
                  <CardContent>
                    <details>
                      <summary className="text-small flex min-h-11 cursor-pointer items-center gap-2 [&::-webkit-details-marker]:hidden">
                        <span className="text-fg min-w-0 flex-1 font-medium break-words">
                          {decision.title}
                        </span>
                        <span className="text-fg-muted shrink-0">
                          {decision.status}
                        </span>
                      </summary>
                      <div className="max-w-full min-w-0 pt-2">
                        <Markdown content={decision.bodyMarkdown} />
                      </div>
                    </details>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <p className="text-fg-muted text-small">No decisions recorded.</p>
          )
        }
      </ResultRegion>
    </div>
  )
}

export function RunVerificationPanel({
  detail,
}: {
  detail: Pick<DeliveryRunDetail, 'checks' | 'criteria'>
}) {
  const { checks, criteria } = detail
  return (
    <div className="flex flex-col gap-4">
      <ResultRegion
        result={checks}
        title="Verification checks could not be loaded"
      >
        {(data) => (
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Independent checks
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.data.length ? (
                <ul className="divide-line flex flex-col gap-3 divide-y">
                  {data.data.map((check) => (
                    <li key={check.id} className="pt-3 first:pt-0">
                      <p className="text-fg text-small font-medium">
                        {check.name} · {check.status}
                        {(check as { evidenceProvenance?: string | null })
                          .evidenceProvenance === 'external' ||
                        (check as { kind?: string }).kind === 'github-checks' ||
                        check.name.toLowerCase().includes('github') ? (
                          <span className="bg-surface-muted text-fg-muted text-caption ml-2 rounded px-1.5 py-0.5 font-medium">
                            GitHub evidence
                          </span>
                        ) : null}
                      </p>
                      {check.command ? (
                        <code className="text-fg text-caption block overflow-x-auto">
                          {check.command}
                        </code>
                      ) : null}
                      <p className="text-fg-muted text-small">
                        {check.summary}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-fg-muted text-small">
                  No verification recorded.
                </p>
              )}
            </CardContent>
          </Card>
        )}
      </ResultRegion>
      <ResultRegion
        result={criteria}
        title="Acceptance criteria could not be loaded"
      >
        {(data) => (
          <Card>
            <CardHeader>
              <CardTitle role="heading" aria-level={2}>
                Acceptance criteria
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="text-fg text-small flex flex-col gap-2">
                {data.data.map((criterion) => (
                  <li key={criterion.id}>
                    {criterion.description} · {criterion.status}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        )}
      </ResultRegion>
    </div>
  )
}

export function RunDevelopmentPanel({
  detail,
}: {
  detail: Pick<DeliveryRunDetail, 'run' | 'development' | 'executions'> & {
    checks?: DeliveryRunDetail['checks']
  }
}) {
  const { run, development, executions, checks } = detail
  return (
    <div className="flex flex-col gap-4">
      <ResultRegion
        result={development}
        title="Development evidence could not be loaded"
      >
        {(data) => {
          const runLinks = data.data.filter(
            (link) =>
              link.runId === run.id ||
              executions.data?.data.some((e) => e.id === link.executionId)
          )
          const prLinks = runLinks.filter((l) => l.kind === 'pull-request')
          const branchLinks = runLinks.filter((l) => l.kind === 'branch')

          const repoName =
            (prLinks[0]?.metadata?.repoFullName as string) ??
            (branchLinks[0]?.metadata?.repoFullName as string) ??
            (prLinks[0]?.label?.includes('#')
              ? prLinks[0].label.split('#')[0]
              : null)

          const branchName =
            branchLinks[0]?.label ??
            (branchLinks[0]?.metadata?.branchName as string) ??
            null

          const checksSummary =
            (prLinks[0]?.metadata?.checkSummary as string) ??
            (checks?.data?.data?.length
              ? `${checks.data.data.filter((c) => c.status === 'passed').length}/${checks.data.data.length} checks passed`
              : null)

          const mergedPr = prLinks.find((l) => l.state === 'merged')
          const mergeStatus = mergedPr
            ? `Merged${mergedPr.metadata?.mergeCommitSha ? ` (${String(mergedPr.metadata.mergeCommitSha).slice(0, 7)})` : ''}`
            : prLinks[0]?.state === 'open'
              ? 'Open'
              : null

          return (
            <div className="flex flex-col gap-4">
              {/* Compact Run Provenance */}
              <Card>
                <CardHeader>
                  <CardTitle role="heading" aria-level={2}>
                    Run provenance
                  </CardTitle>
                  <CardDescription>
                    Repository, branch, pull requests, checks, and merge state
                    for this run.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="border-line bg-surface-muted/30 grid gap-3 rounded-md border p-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <span className="text-fg-muted text-caption block">
                        Repository
                      </span>
                      <span className="text-fg font-medium">
                        {repoName ?? 'Not recorded'}
                      </span>
                    </div>
                    <div>
                      <span className="text-fg-muted text-caption block">
                        Branch
                      </span>
                      <span className="text-fg font-medium">
                        {branchName ?? 'Not recorded'}
                      </span>
                    </div>
                    <div>
                      <span className="text-fg-muted text-caption block">
                        Pull requests
                      </span>
                      <div className="flex flex-col gap-1">
                        {prLinks.length ? (
                          prLinks.map((pr) => {
                            const href = safeDevelopmentUrl(pr.url)
                            return href ? (
                              <a
                                key={pr.id}
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-info inline-flex min-h-[44px] items-center gap-1 font-medium hover:underline"
                              >
                                <span>{pr.label ?? `#${pr.externalId}`}</span>
                                <span className="text-fg-muted text-caption">
                                  [{pr.state ?? 'unknown'}]
                                </span>
                              </a>
                            ) : (
                              <span
                                key={pr.id}
                                className="text-fg-muted flex min-h-[44px] items-center"
                              >
                                {pr.label ?? `#${pr.externalId}`}
                              </span>
                            )
                          })
                        ) : (
                          <span className="text-fg-muted flex min-h-[44px] items-center">
                            None
                          </span>
                        )}
                      </div>
                    </div>
                    <div>
                      <span className="text-fg-muted text-caption block">
                        Checks & Merge
                      </span>
                      <span className="text-fg block font-medium">
                        {checksSummary ?? 'No checks'}
                      </span>
                      {mergeStatus ? (
                        <span className="text-fg-muted text-caption block">
                          {mergeStatus}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Development Evidence Links */}
              <Card>
                <CardHeader>
                  <CardTitle role="heading" aria-level={2}>
                    Development evidence
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="text-fg text-small flex flex-col gap-2">
                    {runLinks.map((link) => {
                      const href = safeDevelopmentUrl(link.url)
                      return (
                        <li
                          key={link.id}
                          className="flex min-h-[44px] items-center gap-2"
                        >
                          {href ? (
                            <a
                              className={linkClass}
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {link.label ?? link.kind}
                            </a>
                          ) : (
                            <span>
                              {link.label ?? link.kind} · Link unavailable
                            </span>
                          )}
                          {link.state ? ` · ${link.state}` : ''}
                          {link.executionId ? (
                            <Link
                              href={`/runs/executions/${link.executionId}`}
                              className={`${linkClass} ml-3`}
                            >
                              Execution
                            </Link>
                          ) : null}
                        </li>
                      )
                    })}
                  </ul>
                </CardContent>
              </Card>
            </div>
          )
        }}
      </ResultRegion>
    </div>
  )
}

export function RunActivityPanel({
  detail,
  query,
}: {
  detail: Pick<DeliveryRunDetail, 'run' | 'activity' | 'executions'>
  query: DeliveryRunQuery
}) {
  const { run, activity, executions } = detail
  return (
    <div className="flex flex-col gap-4">
      <ResultRegion result={activity} title="Run activity could not be loaded">
        {(data) => (
          <div className="flex flex-col gap-4">
            <Card>
              <CardHeader>
                <CardTitle role="heading" aria-level={2}>
                  Activity
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ActivityTimeline
                  events={data.data}
                  executions={executions.data?.data ?? []}
                />
              </CardContent>
            </Card>
            <nav
              aria-label="Activity pagination"
              className="text-small flex gap-4"
            >
              {query.activityCursor ? (
                <Link
                  className={linkClass}
                  href={pageHref(run.id, query, 'activity')}
                >
                  Latest activity
                </Link>
              ) : null}
              {data.has_more && data.data.length ? (
                <Link
                  className={linkClass}
                  href={pageHref(
                    run.id,
                    query,
                    'activity',
                    data.data[data.data.length - 1]!.id
                  )}
                >
                  Older activity
                </Link>
              ) : null}
            </nav>
          </div>
        )}
      </ResultRegion>
    </div>
  )
}

export function runSectionLabels(canViewTranscripts: boolean) {
  return DELIVERY_RUN_SECTIONS.filter(
    (label) => label !== 'Transcripts & traces' || canViewTranscripts
  )
}

/** The visible run section: the URL query when valid, Overview otherwise. */
export function resolveRunSection(
  query: DeliveryRunQuery,
  canViewTranscripts = false
): string {
  const available = new Set(
    runSectionLabels(canViewTranscripts).map((label) => label.toLowerCase())
  )
  return available.has(query.section ?? 'overview')
    ? (query.section ?? 'overview')
    : 'overview'
}

export function RunTabs({
  runId,
  query,
  canViewTranscripts = false,
  children,
}: {
  runId: string
  query: DeliveryRunQuery
  canViewTranscripts?: boolean
  children: ReactNode
}) {
  const sectionLabels = runSectionLabels(canViewTranscripts)
  const availableSections = new Set(
    sectionLabels.map((label) => label.toLowerCase())
  )
  const activeSection = resolveRunSection(query, canViewTranscripts)
  const sectionGroups = RUN_SECTION_GROUPS.map((group) => ({
    ...group,
    sections: group.sections.filter((section) =>
      availableSections.has(section)
    ),
  })).filter((group) => group.sections.length > 0)
  const activeGroup =
    sectionGroups.find((group) =>
      (group.sections as readonly string[]).includes(activeSection)
    ) ?? sectionGroups[0]!
  const sectionHref = (section: string) => pageHref(runId, query, section)

  return (
    <div className="min-w-0">
      <nav aria-label="Run sections" className="mt-4 min-w-0">
        <div className="border-line grid grid-cols-5 border-b sm:hidden">
          {sectionGroups.map((group) => {
            const active = group.key === activeGroup.key
            return (
              <Link
                key={group.key}
                href={sectionHref(group.sections[0]!)}
                aria-current={active ? 'page' : undefined}
                className={`focus-visible:outline-info text-caption flex min-h-11 min-w-0 items-center justify-center border-b-2 px-1 text-center font-medium focus-visible:outline-2 focus-visible:outline-offset-2 ${active ? 'border-fg text-fg' : 'text-fg-muted border-transparent'}`}
              >
                <span className="truncate">{group.label}</span>
              </Link>
            )
          })}
        </div>
        {activeGroup.sections.length > 1 ? (
          <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 py-2 sm:hidden">
            {activeGroup.sections.map((section) => (
              <Link
                key={section}
                href={sectionHref(section)}
                aria-current={activeSection === section ? 'page' : undefined}
                className={`focus-visible:outline-info text-caption min-h-10 content-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 ${activeSection === section ? 'text-fg font-semibold' : 'text-fg-muted'}`}
              >
                {sectionLabels.find((label) => label.toLowerCase() === section)}
              </Link>
            ))}
          </div>
        ) : null}
        <div className="border-line mt-4 hidden border-b pb-1.5 sm:block">
          <div className="flex min-w-0 [scrollbar-width:none] items-center gap-1 overflow-x-auto [&::-webkit-scrollbar]:hidden">
            {sectionLabels.map((label) => {
              const active = activeSection === label.toLowerCase()
              return (
                <Link
                  key={label}
                  href={sectionHref(label.toLowerCase())}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'focus-visible:outline-info text-small flex h-8 shrink-0 items-center rounded-sm px-2.5 font-medium whitespace-nowrap transition-colors duration-180 focus-visible:outline-2 focus-visible:outline-offset-1',
                    active
                      ? 'bg-raised text-fg shadow-raised'
                      : 'text-fg-muted hover:text-fg'
                  )}
                >
                  {label}
                </Link>
              )
            })}
          </div>
        </div>
      </nav>
      {children}
    </div>
  )
}
export function RunDetailSections({
  detail,
  query,
  now,
}: {
  detail: DeliveryRunDetail
  query: DeliveryRunQuery
  now: number
}) {
  const activeSection = resolveRunSection(query)
  const activeLabel =
    DELIVERY_RUN_SECTIONS.find(
      (label) => label.toLowerCase() === activeSection
    ) ?? 'Overview'
  const run = detail.run
  const displayStatus = ['completed', 'failed', 'canceled'].includes(run.status)
    ? (run.result ?? run.status)
    : run.status
  const durationSeconds =
    run.startedAt !== null
      ? Math.max(0, (run.completedAt ?? now) - run.startedAt)
      : null
  const usageTotals = summarizeUsageTotals(
    detail.usageSummary?.error ? null : detail.usageSummary?.data,
    detail.taskRollups?.error ? [] : (detail.taskRollups?.data ?? [])
  )
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <TimelineHeader
        breadcrumbs={[
          { label: 'Runs', href: '/runs' },
          ...(detail.issue.data
            ? [
                {
                  label: detail.issue.data.identifier,
                  href: `/issues/${encodeURIComponent(detail.issue.data.identifier)}`,
                },
              ]
            : []),
        ]}
        title={runLabel({
          issueIdentifier: detail.issue.data?.identifier,
          title: run.title,
          number: run.number,
        })}
        status={displayStatus}
        extraBadges={
          <Badge variant="outline" tone="neutral">
            <span className="capitalize">{run.strategy}</span>
          </Badge>
        }
        recordId={run.id}
        trigger={run.sourceRef ?? undefined}
        startedAt={run.startedAt ?? run.createdAt}
        durationSeconds={durationSeconds}
        agentCount={detail.executions.data?.data.length ?? null}
        totalTokens={usageTotals.totalTokens}
        totalCostUsd={usageTotals.totalCostUsd}
        costCurrency={usageTotals.costCurrency}
        costBasis={usageTotals.costBasis}
      />
      <RunTabs runId={detail.run.id} query={query}>
        <section aria-label={activeLabel} className="mt-4">
          {activeSection === 'overview' ? (
            <RunOverviewPanel detail={detail} now={now} />
          ) : activeSection === 'plan' ? (
            <RunPlanPanel detail={detail} query={query} />
          ) : activeSection === 'steps' ? (
            <RunStepsPanel detail={detail} />
          ) : activeSection === 'tasks' ? (
            <RunTasksPanel detail={detail} />
          ) : activeSection === 'orchestration' ? (
            <RunOrchestrationPanel detail={detail} now={now} query={query} />
          ) : activeSection === 'briefs' ? (
            <RunBriefsPanel detail={detail} />
          ) : activeSection === 'reports' ? (
            <RunReportsPanel detail={detail} query={query} />
          ) : activeSection === 'decisions' ? (
            <RunDecisionsPanel detail={detail} />
          ) : activeSection === 'verification' ? (
            <RunVerificationPanel detail={detail} />
          ) : activeSection === 'development' ? (
            <RunDevelopmentPanel detail={detail} />
          ) : activeSection === 'activity' ? (
            <RunActivityPanel detail={detail} query={query} />
          ) : (
            <RunOverviewPanel detail={detail} now={now} />
          )}
        </section>
      </RunTabs>
    </div>
  )
}

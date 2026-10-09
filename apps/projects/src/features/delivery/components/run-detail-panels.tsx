import Link from 'next/link'
import type { ReactNode } from 'react'
import type { Result } from '@876/projects/contracts'
import { AppError } from '@876/ui/app-error'
import { Markdown } from '@876/ui/markdown'
import { Tabs, TabsContent } from '@876/ui/tabs'
import type {
  DeliveryRunDetail,
  DeliveryRunQuery,
} from '@/types/delivery-run-detail'
import { ActivityTimeline } from './activity-timeline'
import { ExecutionTree } from './execution-tree'
import { RunSummary } from './run-summary'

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
    sections: ['development', 'activity', 'transcripts'],
  },
] as const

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
    return <AppError title={title} error={result.error} variant="banner" />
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
  return `/delivery/runs/${encodeURIComponent(runId)}?${params.toString()}#${section}`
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
  now,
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
  >
  now: number
}) {
  const { run, issue, project, executions, checks, criteria, reports } = detail
  return (
    <div className="space-y-4">
      {issue.error ? (
        <AppError
          title="Issue context could not be loaded"
          error={issue.error}
          variant="banner"
        />
      ) : null}
      <ResultRegion
        result={project}
        title="Project context could not be loaded"
      >
        {(data) => (
          <Link
            href={`/projects/${data.slug}`}
            className="text-sm underline underline-offset-4"
          >
            {data.name}
          </Link>
        )}
      </ResultRegion>
      <RunSummary
        run={run}
        issue={issue.data}
        executions={executions.data?.data ?? null}
        checks={checks.data?.data ?? null}
        criteria={criteria.data?.data ?? null}
        reportCount={reports.data?.data.length ?? null}
        reportsHaveMore={reports.data?.has_more ?? false}
        now={now}
      />
      {[executions.error, checks.error, criteria.error, reports.error].map(
        (error, index) =>
          error ? (
            <AppError
              key={index}
              title="Some delivery evidence is unavailable"
              error={error}
              variant="banner"
            />
          ) : null
      )}
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Started</dt>
          <dd>
            {run.startedAt === null
              ? 'Not started'
              : new Date(run.startedAt * 1000).toISOString()}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Completed</dt>
          <dd>
            {run.completedAt === null
              ? 'Not completed'
              : new Date(run.completedAt * 1000).toISOString()}
          </dd>
        </div>
      </dl>
    </div>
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
    <div className="space-y-4">
      <ResultRegion
        result={plan}
        title="Implementation plan could not be loaded"
      >
        {(data) => (
          <section className="min-w-0 border-b pb-3">
            <div>
              <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{data.title}</span>
                <span className="text-muted-foreground text-xs">
                  {data.status} · revision {data.revisionCount}
                </span>
              </div>
              {data.summary ? (
                <p className="text-muted-foreground mt-2 text-sm">
                  {data.summary}
                </p>
              ) : null}
              {data.bodyMarkdown ? (
                <div className="mt-3 max-w-full min-w-0">
                  <Markdown content={data.bodyMarkdown} />
                </div>
              ) : (
                <p className="text-muted-foreground mt-2 text-sm">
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
                className="text-info mt-2 inline-flex min-h-11 items-center text-sm font-medium hover:underline"
              >
                {data.bodyMarkdown ? 'Close plan' : 'Read plan'}
              </Link>
            </div>
          </section>
        )}
      </ResultRegion>
      <h3 className="font-medium">Delivery targets</h3>
      {run.targets.length ? (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {run.targets.map((target) => (
            <li key={target} className="font-mono break-words">
              {target}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">No targets recorded.</p>
      )}
      <p className="text-muted-foreground text-sm">
        Phases, implementation tasks, briefs and decisions track execution under
        this issue-owned plan.
      </p>
    </div>
  )
}

export function RunStepsPanel({
  detail,
}: {
  detail: Pick<DeliveryRunDetail, 'steps'>
}) {
  const { steps } = detail
  return (
    <div className="space-y-4">
      <ResultRegion result={steps} title="Steps could not be loaded">
        {(data) =>
          data.data.length ? (
            <ol className="space-y-4">
              {data.data.map((step) => (
                <li key={step.id}>
                  <h3 className="font-medium">
                    {step.position + 1}. {step.title}{' '}
                    <span className="text-muted-foreground text-sm">
                      · {step.status}
                    </span>
                  </h3>
                  {step.kind === 'phase' && step.goalMarkdown ? (
                    <Markdown content={step.goalMarkdown} />
                  ) : null}
                  <Markdown content={step.descriptionMarkdown} />
                  {step.completionCriteria?.length ? (
                    <ul className="list-disc space-y-1 pl-5 text-sm">
                      {step.completionCriteria.map((criterion) => (
                        <li key={criterion}>{criterion}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-muted-foreground text-sm">No steps recorded.</p>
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
          <ul className="space-y-3">
            {data.data.map((task) => (
              <li key={task.id} className="rounded-lg border p-3">
                <div className="font-medium">
                  {task.key ? `${task.key} · ` : ''}
                  {task.title}{' '}
                  <span className="text-muted-foreground text-sm">
                    · {task.runAttempt?.status ?? task.status}
                  </span>
                </div>
                {task.description ? (
                  <p className="text-muted-foreground mt-1 text-sm">
                    {task.description}
                  </p>
                ) : null}
                {task.blockingReason ? (
                  <p className="mt-1 text-sm">Blocked: {task.blockingReason}</p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">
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
    <div className="space-y-4">
      <ResultRegion result={executions} title="Executions could not be loaded">
        {(data) => (
          <div className="space-y-3">
            {reports.error ? (
              <AppError
                title="Report status unavailable"
                error={reports.error}
                variant="banner"
              />
            ) : null}
            {checks.error ? (
              <AppError
                title="Verification unavailable"
                error={checks.error}
                variant="banner"
              />
            ) : null}
            <ExecutionTree
              executions={data.data}
              reports={reports.data?.data ?? []}
              checks={checks.data?.data ?? []}
              now={now}
              reportsComplete={
                !!reports.data && !reports.data.has_more && !query.reportCursor
              }
              checksComplete={!!checks.data}
            />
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
    <div className="space-y-4">
      <ResultRegion result={briefs} title="Briefs could not be loaded">
        {(data) =>
          data.data.length ? (
            <div className="space-y-4">
              {data.data.map((brief) => (
                <details key={brief.id} className="rounded-md border p-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    {brief.title} · {brief.status}
                  </summary>
                  <Markdown content={brief.bodyMarkdown} />
                </details>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">No briefs recorded.</p>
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
    <div className="space-y-4">
      <ResultRegion result={reports} title="Reports could not be loaded">
        {(data) => (
          <div className="space-y-4">
            {data.data.length ? (
              <ul className="space-y-3">
                {data.data.map((report) => (
                  <li key={report.id}>
                    <Link
                      href={`/reports/delivery/${report.id}`}
                      className="font-medium underline underline-offset-4"
                    >
                      {report.title}
                    </Link>
                    <p className="text-muted-foreground text-sm">
                      {report.kind} · {report.status} ·{' '}
                      {report.outcome ?? 'Outcome unknown'} · #{report.sequence}
                    </p>
                    <p className="text-sm">{report.summary}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">
                No reports on this page.
              </p>
            )}
            <nav aria-label="Report pagination" className="flex gap-4 text-sm">
              {query.reportCursor ? (
                <Link
                  className="underline"
                  href={pageHref(run.id, query, 'reports')}
                >
                  Newest reports
                </Link>
              ) : null}
              {data.has_more && data.data.length ? (
                <Link
                  className="underline"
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
    <div className="space-y-4">
      <ResultRegion result={decisions} title="Decisions could not be loaded">
        {(data) =>
          data.data.length ? (
            <div className="space-y-5">
              {data.data.map((decision) => (
                <details key={decision.id} className="border-b py-2">
                  <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1 font-medium break-words">
                      {decision.title}
                    </span>
                    <span className="text-muted-foreground shrink-0">
                      {decision.status}
                    </span>
                  </summary>
                  <div className="max-w-full min-w-0 pt-2">
                    <Markdown content={decision.decisionMarkdown} />
                    <h4 className="mt-3 text-sm font-medium">Rationale</h4>
                    <Markdown content={decision.rationaleMarkdown} />
                  </div>
                </details>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">
              No decisions recorded.
            </p>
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
    <div className="space-y-4">
      <ResultRegion
        result={checks}
        title="Verification checks could not be loaded"
      >
        {(data) => (
          <div>
            <h3 className="mb-3 font-medium">Independent checks</h3>
            {data.data.length ? (
              <ul className="space-y-3">
                {data.data.map((check) => (
                  <li key={check.id}>
                    <p className="text-sm font-medium">
                      {check.name} · {check.status}
                    </p>
                    {check.command ? (
                      <code className="block overflow-x-auto text-xs">
                        {check.command}
                      </code>
                    ) : null}
                    <p className="text-muted-foreground text-sm">
                      {check.summary}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground text-sm">
                No verification recorded.
              </p>
            )}
          </div>
        )}
      </ResultRegion>
      <ResultRegion
        result={criteria}
        title="Acceptance criteria could not be loaded"
      >
        {(data) => (
          <div>
            <h3 className="mb-3 font-medium">Acceptance criteria</h3>
            <ul className="space-y-2 text-sm">
              {data.data.map((criterion) => (
                <li key={criterion.id}>
                  {criterion.description} · {criterion.status}
                </li>
              ))}
            </ul>
          </div>
        )}
      </ResultRegion>
    </div>
  )
}

export function RunDevelopmentPanel({
  detail,
}: {
  detail: Pick<DeliveryRunDetail, 'run' | 'development' | 'executions'>
}) {
  const { run, development, executions } = detail
  return (
    <div className="space-y-4">
      <ResultRegion
        result={development}
        title="Development evidence could not be loaded"
      >
        {(data) => (
          <ul className="space-y-2 text-sm">
            {data.data
              .filter(
                (link) =>
                  link.implementationRunId === run.id ||
                  executions.data?.data.some(
                    (e) => e.id === link.agentExecutionId
                  )
              )
              .map((link) => {
                const href = safeDevelopmentUrl(link.url)
                return (
                  <li key={link.id}>
                    {href ? (
                      <a
                        className="underline underline-offset-4"
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {link.label ?? link.kind}
                      </a>
                    ) : (
                      <span>{link.label ?? link.kind} · Link unavailable</span>
                    )}
                    {link.state ? ` · ${link.state}` : ''}
                    {link.agentExecutionId ? (
                      <Link
                        href={`/delivery/executions/${link.agentExecutionId}`}
                        className="ml-3 underline"
                      >
                        Execution
                      </Link>
                    ) : null}
                  </li>
                )
              })}
          </ul>
        )}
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
    <div className="space-y-4">
      <ResultRegion
        result={activity}
        title="Delivery activity could not be loaded"
      >
        {(data) => (
          <div className="space-y-4">
            <ActivityTimeline
              events={data.data}
              executions={executions.data?.data ?? []}
            />
            <nav
              aria-label="Activity pagination"
              className="flex gap-4 text-sm"
            >
              {query.activityCursor ? (
                <Link
                  className="underline"
                  href={pageHref(run.id, query, 'activity')}
                >
                  Latest activity
                </Link>
              ) : null}
              {data.has_more && data.data.length ? (
                <Link
                  className="underline"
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
  const sectionLabels = DELIVERY_RUN_SECTIONS.filter(
    (label) => label !== 'Transcripts & traces' || canViewTranscripts
  )
  const availableSections = new Set(
    sectionLabels.map((label) => label.toLowerCase())
  )
  const activeSection = availableSections.has(query.section ?? 'overview')
    ? (query.section ?? 'overview')
    : 'overview'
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
    <Tabs
      key={query.section ?? 'overview'}
      defaultValue={
        sectionLabels
          .find((label) => label.toLowerCase() === query.section)
          ?.toLowerCase() ?? 'overview'
      }
      className="min-w-0"
    >
      <nav aria-label="Delivery run sections" className="mt-4 min-w-0">
        <div className="grid grid-cols-5 border-b sm:hidden">
          {sectionGroups.map((group) => {
            const active = group.key === activeGroup.key
            return (
              <Link
                key={group.key}
                href={sectionHref(group.sections[0]!)}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-11 min-w-0 items-center justify-center border-b-2 px-1 text-center text-xs font-medium ${active ? 'border-primary text-foreground' : 'text-muted-foreground border-transparent'}`}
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
                className={`min-h-10 content-center text-xs ${activeSection === section ? 'text-foreground font-semibold' : 'text-muted-foreground'}`}
              >
                {sectionLabels.find((label) => label.toLowerCase() === section)}
              </Link>
            ))}
          </div>
        ) : null}
        <div className="hidden flex-wrap gap-1 border-b pb-2 sm:flex">
          {sectionLabels.map((label) => (
            <Link
              key={label}
              href={sectionHref(label.toLowerCase())}
              aria-current={
                activeSection === label.toLowerCase() ? 'page' : undefined
              }
              className={`min-h-10 content-center rounded-md px-3 text-sm font-medium ${activeSection === label.toLowerCase() ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              {label}
            </Link>
          ))}
        </div>
      </nav>
      {children}
    </Tabs>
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
  return (
    <RunTabs runId={detail.run.id} query={query}>
      <TabsContent value="overview" id="overview">
        <RunOverviewPanel detail={detail} now={now} />
      </TabsContent>
      <TabsContent value="plan" id="plan">
        <RunPlanPanel detail={detail} query={query} />
      </TabsContent>
      <TabsContent value="steps" id="steps">
        <RunStepsPanel detail={detail} />
      </TabsContent>
      <TabsContent value="tasks" id="tasks">
        <RunTasksPanel detail={detail} />
      </TabsContent>
      <TabsContent value="orchestration" id="orchestration">
        <RunOrchestrationPanel detail={detail} now={now} query={query} />
      </TabsContent>
      <TabsContent value="briefs" id="briefs">
        <RunBriefsPanel detail={detail} />
      </TabsContent>
      <TabsContent value="reports" id="reports">
        <RunReportsPanel detail={detail} query={query} />
      </TabsContent>
      <TabsContent value="decisions" id="decisions">
        <RunDecisionsPanel detail={detail} />
      </TabsContent>
      <TabsContent value="verification" id="verification">
        <RunVerificationPanel detail={detail} />
      </TabsContent>
      <TabsContent value="development" id="development">
        <RunDevelopmentPanel detail={detail} />
      </TabsContent>
      <TabsContent value="activity" id="activity">
        <RunActivityPanel detail={detail} query={query} />
      </TabsContent>
    </RunTabs>
  )
}

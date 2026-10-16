'use client'

import Link from 'next/link'
import { ProjectMark } from '@876/projects-ui/project-mark'
import type { Result } from '@876/projects'
import type {
  ActiveDeliveryWork,
  ActiveDeliveryScope,
  ActiveDeliveryWorkList,
  ExecutionReportSummary,
  HomeDashboardIssueSummary,
  HomeDashboardProjectSummary,
} from '@876/projects/contracts'
import {
  ChartBarIcon,
  CheckCircle,
  FolderIcon,
  InboxIcon,
  SignalIcon,
  XCircle,
} from '@876/ui/icons'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'
import { StatBlock } from '@/design-system/data/stat-block'
import { StatusDot } from '@/design-system/data/status-dot'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { cn } from '@876/core/utils'

import { useLegacyLiveDelivery } from './use-legacy-live-delivery'
import type {
  LiveFreshness,
  LiveRefreshDiagnostics,
} from '@/types/live-delivery-client'
import {
  LiveDebug,
  LiveRefreshStatus,
  MAX_STALE_RETAIN_SECONDS,
} from '@/features/live/components/live-refresh-status'
import { LiveDeliverySection } from '@/features/live/components/live-delivery-section'
import { LiveScopeCard } from '@/features/live/components/live-scope-card'
import {
  isExecutionLive,
  workExecutions,
} from '@/features/live/execution-liveness'
import { useLiveDelivery } from '@/features/live/hooks/use-live-delivery'
import {
  activeAgentCount,
  relativeActivity,
  sortHomeActiveWork,
} from './live-presence'

const HOME_POLL_ACTIVE_MS = 5_000
const HOME_POLL_IDLE_MS = 25_000
const ISSUE_LIMIT = 5
const PROJECT_LIMIT = 5
const REPORTS_LIMIT = 6
const EMPTY_ACTIVE_WORK: ActiveDeliveryWork[] = []
const EMPTY_SCOPES: ActiveDeliveryScope[] = []

type HomeSummary = {
  mine: number
  open: number
  activeRuns: number
  activeExecutions: number
  dueSoon: number
}

export type HomeDashboardProps = {
  canViewDelivery: boolean
  initialActive: Result<ActiveDeliveryWorkList>
  initialNow: number | null
  initialStatus?: 'ok' | 'error'
  initialScopes?: ActiveDeliveryScope[]
  summary: HomeSummary
  issues: HomeDashboardIssueSummary[]
  projects: HomeDashboardProjectSummary[]
  reports: ExecutionReportSummary[]
}

function issueOrder(
  a: HomeDashboardIssueSummary,
  b: HomeDashboardIssueSummary
): number {
  const active = Number(b.startedAt !== null) - Number(a.startedAt !== null)
  const blocked = Number(b.blocked) - Number(a.blocked)
  const due = Number(b.dueDate !== null) - Number(a.dueDate !== null)
  const priority =
    ['urgent', 'high', 'medium', 'low', 'none'].indexOf(a.priority) -
    ['urgent', 'high', 'medium', 'low', 'none'].indexOf(b.priority)
  return active || blocked || due || priority || b.updatedAt - a.updatedAt
}

export function LiveWorkRow({
  item,
  now,
  freshness = 'fresh',
}: {
  item: ActiveDeliveryWork
  now: number
  freshness?: LiveFreshness
}) {
  const executions = workExecutions(item)
  const live = executions.some((execution) => isExecutionLive(execution, now))
  const lastUpdate = item.meaningfulActivityAt ?? item.latestActivity.at
  const scope: ActiveDeliveryScope = {
    object: 'active-delivery-scope',
    scope: {
      kind: 'issue',
      id: item.issue.id,
      identifier: item.issue.identifier,
      title: item.issue.title,
    },
    project: item.project,
    summary: item.issue.summary,
    deliveryState: item.run?.status === 'verifying' ? 'verifying' : 'active',
    lifecycle: {
      state:
        item.run?.status === 'verifying' && live
          ? 'verifying'
          : live
            ? 'live'
            : 'waiting',
      reason: null,
      startedAt: item.run?.startedAt ?? null,
      lastActivityAt: lastUpdate,
      completedAt: null,
      failedAt: null,
      contested: false,
    },
    signal: {
      state: live ? 'live' : 'lost',
      lastSeenAt:
        Math.max(
          0,
          ...executions.map((execution) => execution.leaseObservedAt ?? 0)
        ) || null,
    },
    clocks: {
      liveSince: item.run?.startedAt ?? null,
      currentWorkStartedAt: item.currentStep?.startedAt ?? null,
      lastMeaningfulActivityAt: lastUpdate,
    },
    presence: {
      state: live ? 'live' : 'offline',
      liveAgentCount: activeAgentCount(item, now),
      liveRunCount: live ? 1 : 0,
      lastActivityAt: lastUpdate,
    },
    progress: {
      issueTotal: 1,
      issueCompleted: 0,
      issueActive: 1,
      issueBlocked: item.blocked ? 1 : 0,
      percent: 0,
      tasks: item.taskCounts,
      current: item.taskPreview?.current,
      upcoming: item.taskPreview?.upcoming,
      recent: item.taskPreview?.recent,
      verification: item.verification,
    },
    currentWork: [item],
    executions,
    recentEvents: item.recentEvents,
    currentWorkHasMore: false,
    lastCompletedIssue: null,
    nextIssue: null,
    cycle: item.cycle
      ? { id: item.cycle.id, number: item.cycle.number, name: item.cycle.name }
      : null,
    latestActivityAt: lastUpdate,
  }
  return (
    <li>
      <LiveScopeCard
        scope={scope}
        now={now}
        variant="embedded"
        freshness={freshness}
      />
    </li>
  )
}

function LiveNow({
  result,
  canViewDelivery,
  now,
  freshness,
  lastSuccessAt,
  authRequired,
  retry,
  diagnostics,
}: {
  result: Result<ActiveDeliveryWorkList>
  canViewDelivery: boolean
  now: number
  freshness: LiveFreshness
  lastSuccessAt: number | null
  authRequired: boolean
  retry: () => void
  diagnostics: LiveRefreshDiagnostics
}) {
  const items = result.data?.data ?? EMPTY_ACTIVE_WORK
  const collapsed =
    freshness !== 'fresh' &&
    lastSuccessAt !== null &&
    now - lastSuccessAt > MAX_STALE_RETAIN_SECONDS
  const liveItems = collapsed ? [] : items
  const sorted = sortHomeActiveWork(liveItems, now)
  const activeRunCount = new Set(
    liveItems.flatMap((item) => (item.run ? [item.run.id] : []))
  ).size
  const agentCount = liveItems.reduce(
    (count, item) => count + activeAgentCount(item, now),
    0
  )
  const interval =
    liveItems.length > 0 ? HOME_POLL_ACTIVE_MS : HOME_POLL_IDLE_MS

  return (
    <ProjectsSection id="live-now" className="lg:col-span-7">
      <ProjectsSectionHeader
        title="Live & active work"
        href={canViewDelivery ? '/delivery' : undefined}
        detail={
          canViewDelivery
            ? `${agentCount} live ${agentCount === 1 ? 'agent' : 'agents'} · ${activeRunCount}${liveItems.length > 0 && result.data?.has_more ? '+' : ''} run${activeRunCount === 1 ? '' : 's'}`
            : undefined
        }
      />
      <ProjectsCard
        padding={false}
        className={cn('px-5 pb-5', sorted.length ? 'pt-2' : 'pt-5')}
      >
        {result.error ? (
          <ProjectsNotice
            title="Live work could not be loaded"
            description={result.error.message}
          />
        ) : null}
        <LiveRefreshStatus
          freshness={freshness}
          lastSuccessAt={lastSuccessAt}
          now={now}
          authRequired={authRequired}
          retry={retry}
          collapsed={collapsed}
        />
        <LiveDebug diagnostics={diagnostics} now={now} />
        {!canViewDelivery ? (
          <p className="text-fg-muted text-[12.5px]">
            Live delivery activity is not available for this workspace.
          </p>
        ) : sorted.length === 0 && !result.error && freshness === 'fresh' ? (
          <ProjectsEmptyState
            icon={<SignalIcon />}
            title="No runs in flight"
            description="Active runs and agents will appear here in real time."
            action={
              <ProjectsButton href="/delivery" variant="ghost" size="sm">
                View delivery
              </ProjectsButton>
            }
          />
        ) : (
          <ul className="divide-line divide-y [&>li:first-child>article]:pt-0">
            {sorted.map((item) => (
              <LiveWorkRow
                key={item.run?.id ?? item.issue.id}
                item={item}
                now={now}
                freshness={freshness}
              />
            ))}
          </ul>
        )}
        <span className="sr-only" aria-live="polite">
          {sorted.length
            ? `Updating live work every ${interval / 1000} seconds.`
            : ''}
        </span>
      </ProjectsCard>
    </ProjectsSection>
  )
}

function SummaryStrip({
  summary,
  liveRuns,
}: {
  summary: HomeSummary
  liveRuns: number | null
}) {
  const cells = [
    { label: 'Mine', value: summary.mine, href: '/issues' },
    { label: 'Open', value: summary.open, href: '/issues' },
    {
      label: 'Live',
      value: liveRuns ?? '—',
      href: '/delivery',
    },
    { label: 'Due soon', value: summary.dueSoon, href: '/issues' },
  ]
  return (
    <section className="min-w-0 lg:col-span-12">
      <ProjectsCard padding={false}>
        <div className="grid grid-cols-2 sm:grid-cols-4">
          {cells.map(({ label, value, href }) => (
            <div
              key={label}
              className="border-line min-w-0 px-5 py-4 even:border-l sm:border-l sm:first:border-l-0"
            >
              <StatBlock
                label={label}
                value={value}
                href={href}
                muted={value === 0}
              />
            </div>
          ))}
        </div>
      </ProjectsCard>
    </section>
  )
}

function MyWork({ issues }: { issues: HomeDashboardIssueSummary[] }) {
  const rows = [...issues].sort(issueOrder).slice(0, ISSUE_LIMIT)
  return (
    <ProjectsSection className="lg:col-span-5">
      <ProjectsSectionHeader title="My work" href="/issues" />
      <ProjectsCard>
        {rows.length ? (
          <ul className="divide-line divide-y">
            {rows.map((issue) => (
              <li key={issue.id}>
                <Link
                  href={`/issues/${issue.identifier}`}
                  className="focus-visible:outline-info flex min-h-14 min-w-0 items-center gap-3 rounded-sm py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <span
                    className={cn(
                      'size-1.5 shrink-0 rounded-full',
                      issue.blocked
                        ? 'bg-warn'
                        : issue.startedAt
                          ? 'bg-info'
                          : 'bg-fg-subtle'
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="text-fg block truncate text-[12.5px] font-medium">
                      {issue.title}
                    </span>
                    <span className="text-fg-muted mt-0.5 block truncate text-[11px]">
                      {issue.identifier} · {issue.status}
                      {issue.dueDate
                        ? ` · Due ${new Date(issue.dueDate * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
                        : ''}
                    </span>
                  </span>
                  {issue.priority === 'urgent' || issue.priority === 'high' ? (
                    <span className="text-bad shrink-0 text-[11px] font-medium capitalize">
                      {issue.priority}
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <ProjectsEmptyState
            icon={<InboxIcon />}
            title="You're clear"
            description="Nothing is assigned to you."
            action={
              <ProjectsButton href="/issues" variant="ghost" size="sm">
                Browse open work
              </ProjectsButton>
            }
          />
        )}
      </ProjectsCard>
    </ProjectsSection>
  )
}

function ActiveProjects({
  projects,
  active,
}: {
  projects: HomeDashboardProjectSummary[]
  active: ActiveDeliveryWork[]
}) {
  const counts = new Map<string, { runs: Set<string>; agents: Set<string> }>()
  for (const work of active) {
    const entry = counts.get(work.project.id) ?? {
      runs: new Set(),
      agents: new Set(),
    }
    if (work.run) entry.runs.add(work.run.id)
    if (work.orchestrator?.presence?.state === 'live')
      entry.agents.add(work.orchestrator.id)
    for (const agent of work.activeExecutions) {
      if (agent.status === 'running' && agent.presence?.state === 'live')
        entry.agents.add(agent.id)
    }
    counts.set(work.project.id, entry)
  }
  const rows = projects
    .filter(
      (project) =>
        project.status !== 'completed' && project.status !== 'canceled'
    )
    .sort((a, b) => {
      const byRuns =
        (counts.get(b.id)?.runs.size ?? 0) - (counts.get(a.id)?.runs.size ?? 0)
      return byRuns || b.updatedAt - a.updatedAt
    })
    .slice(0, PROJECT_LIMIT)

  return (
    <ProjectsSection className="lg:col-span-7">
      <ProjectsSectionHeader title="Projects" href="/projects" />
      <ProjectsCard>
        {rows.length ? (
          <ul className="divide-line divide-y">
            {rows.map((project) => {
              const activity = counts.get(project.id)
              return (
                <li key={project.id}>
                  <Link
                    href={`/projects/${project.id}`}
                    className="focus-visible:outline-info flex min-h-14 min-w-0 items-center gap-3 rounded-sm py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <ProjectMark
                      name={project.name}
                      identity={project.identity}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="text-fg block truncate text-[12.5px] font-medium">
                        {project.name}
                      </span>
                      <span className="text-fg-muted mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-[11px]">
                        <span>{project.key}</span>
                        <StatusDot
                          tone={
                            project.status === 'active' ? 'positive' : 'neutral'
                          }
                        >
                          {project.status}
                        </StatusDot>
                      </span>
                      {activity?.runs.size ? (
                        <span className="text-fg-muted mt-1 block max-w-full truncate text-[11px] tabular-nums">
                          {activity.runs.size}{' '}
                          {activity.runs.size === 1 ? 'run' : 'runs'} ·{' '}
                          {activity.agents.size} agents
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        ) : (
          <ProjectsEmptyState
            icon={<FolderIcon />}
            title="No active projects"
            description="Projects you can access will appear here."
            action={
              <ProjectsButton href="/projects/new" variant="ghost" size="sm">
                New project
              </ProjectsButton>
            }
          />
        )}
      </ProjectsCard>
    </ProjectsSection>
  )
}

function RecentReports({
  reports,
  now,
}: {
  reports: ExecutionReportSummary[]
  now: number
}) {
  return (
    <ProjectsSection className="lg:col-span-5">
      <ProjectsSectionHeader
        title="Recently completed"
        href="/reports/delivery"
      />
      <ProjectsCard>
        {reports.length ? (
          <ul className="divide-line min-w-0 divide-y">
            {reports.slice(0, REPORTS_LIMIT).map((report) => (
              <li key={report.id} className="min-w-0 py-2.5 first:pt-0">
                <Link
                  href={`/reports/delivery/${report.id}`}
                  className="focus-visible:outline-info flex min-h-11 min-w-0 items-start gap-2 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  {report.result === 'failed' ? (
                    <XCircle
                      className="text-bad mt-0.5 size-4 shrink-0"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle
                      className="text-good mt-0.5 size-4 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="text-fg block truncate text-[12.5px] font-medium">
                      {report.projectKey} · {report.issueIdentifier} · Run #
                      {report.runNumber}
                    </span>
                    <span className="text-fg-muted mt-0.5 line-clamp-2 block text-[11.5px] break-words">
                      {report.summary || report.title}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    {report.result ? (
                      <StatusDot
                        tone={
                          report.result === 'failed'
                            ? 'negative'
                            : report.result === 'partial'
                              ? 'warning'
                              : 'positive'
                        }
                      >
                        {report.result}
                      </StatusDot>
                    ) : null}
                    <time
                      suppressHydrationWarning
                      dateTime={new Date(
                        report.submittedAt * 1000
                      ).toISOString()}
                      title={new Date(report.submittedAt * 1000).toISOString()}
                      className="text-fg-muted text-[11px] tabular-nums"
                    >
                      {relativeActivity(report.submittedAt, now)}
                    </time>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <ProjectsEmptyState
            icon={<ChartBarIcon />}
            title="No completed runs yet"
            description="Finished runs and their reports will appear here."
            action={
              <ProjectsButton
                href="/reports/delivery"
                variant="ghost"
                size="sm"
              >
                Browse reports
              </ProjectsButton>
            }
          />
        )}
      </ProjectsCard>
    </ProjectsSection>
  )
}

export function HomeDashboard({
  canViewDelivery,
  initialActive,
  initialNow,
  initialScopes,
  initialStatus = 'ok',
  summary,
  issues,
  projects,
  reports,
}: HomeDashboardProps) {
  const liveDelivery = useLiveDelivery(
    initialScopes ?? EMPTY_SCOPES,
    initialNow,
    canViewDelivery && initialScopes !== undefined,
    false,
    initialStatus
  )
  const legacy = useLegacyLiveDelivery(
    initialActive.data,
    initialNow,
    initialActive.error ? 'error' : initialStatus,
    canViewDelivery && initialScopes === undefined
  )
  const selected = initialScopes === undefined ? legacy : liveDelivery
  const now = selected.now
  const live =
    initialScopes === undefined
      ? legacy.data.data
      : liveDelivery.scopes.flatMap((scope) => scope.currentWork)
  const confirmedAt = selected.lastSuccessAt
  const workingRuns =
    confirmedAt === null
      ? null
      : new Set(
          live
            .filter((item) =>
              workExecutions(item).some((execution) =>
                isExecutionLive(execution, confirmedAt)
              )
            )
            .flatMap((item) => (item.run ? [item.run.id] : []))
        ).size

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6 pb-[calc(env(safe-area-inset-bottom)+8rem)] lg:grid-cols-12 lg:gap-8">
      <SummaryStrip summary={summary} liveRuns={workingRuns} />
      {initialScopes !== undefined ? (
        canViewDelivery ? (
          <LiveDeliverySection {...liveDelivery} variant="embedded" />
        ) : null
      ) : (
        <LiveNow
          result={{ data: legacy.data, error: null }}
          canViewDelivery={canViewDelivery}
          now={now}
          freshness={legacy.freshness}
          lastSuccessAt={legacy.lastSuccessAt}
          authRequired={legacy.authRequired}
          retry={legacy.retry}
          diagnostics={legacy}
        />
      )}
      <MyWork issues={issues} />
      <ActiveProjects projects={projects} active={live} />
      <RecentReports
        reports={reports}
        now={initialScopes === undefined ? now : liveDelivery.now}
      />
    </div>
  )
}

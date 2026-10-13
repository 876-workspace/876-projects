'use client'

import Link from 'next/link'
import { ProjectMark } from '@876/projects-ui/project-mark'
import { useEffect, useState } from 'react'
import type { Result } from '@876/projects'
import type {
  ActiveDeliveryWork,
  ActiveDeliveryScope,
  ActiveDeliveryWorkList,
  ExecutionReportSummary,
  HomeDashboardIssueSummary,
  HomeDashboardProjectSummary,
} from '@876/projects/contracts'
import { CheckCircle, XCircle } from '@876/ui/icons'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '@/design-system/primitives/projects-section-header'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { cn } from '@876/core/utils'

import { deliveryClient } from '@/lib/client/delivery'
import { LiveDeliverySection } from '@/features/live/components/live-delivery-section'
import { LiveScopeCard } from '@/features/live/components/live-scope-card'
import {
  isExecutionLive,
  workExecutions,
} from '@/features/live/execution-liveness'
import { useLiveDelivery } from '@/features/live/hooks/use-live-delivery'
import { useNow } from '@/features/live/hooks/use-now'
import {
  activeAgentCount,
  liveHomeWork,
  mergeLiveWork,
  relativeActivity,
  sortHomeActiveWork,
} from './live-presence'

const HOME_POLL_ACTIVE_MS = 5_000
const HOME_POLL_IDLE_MS = 25_000
const ISSUE_LIMIT = 5
const PROJECT_LIMIT = 5
const REPORTS_LIMIT = 6
const EMPTY_ACTIVE_WORK: ActiveDeliveryWork[] = []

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
  initialNow: number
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
}: {
  item: ActiveDeliveryWork
  now: number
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
      <LiveScopeCard scope={scope} now={now} variant="embedded" />
    </li>
  )
}

function LiveNow({
  result,
  canViewDelivery,
  now,
  refreshFailed,
}: {
  result: Result<ActiveDeliveryWorkList>
  canViewDelivery: boolean
  now: number
  refreshFailed: boolean
}) {
  const items = result.data?.data ?? EMPTY_ACTIVE_WORK
  const liveItems = liveHomeWork(items, now)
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
        {refreshFailed ? (
          <p role="status" className="text-fg-muted mb-2 text-[11px]">
            Could not refresh live work. Showing the latest available state.
          </p>
        ) : null}
        {!canViewDelivery ? (
          <p className="text-fg-muted text-[12.5px]">
            Live delivery activity is not available for this workspace.
          </p>
        ) : sorted.length === 0 && !result.error ? (
          <p className="text-fg-muted text-[12.5px]">
            No active Runs or agents right now.
          </p>
        ) : (
          <ul className="divide-line divide-y [&>li:first-child>article]:pt-0">
            {sorted.map((item) => (
              <LiveWorkRow
                key={item.run?.id ?? item.issue.id}
                item={item}
                now={now}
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

function SummaryStrip({ summary }: { summary: HomeSummary }) {
  const cells = [
    { label: 'Mine', value: summary.mine, href: '/issues' },
    { label: 'Open', value: summary.open, href: '/issues' },
    {
      label: 'Live',
      value: summary.activeRuns,
      href: '/delivery',
    },
    { label: 'Due soon', value: summary.dueSoon, href: '/issues' },
  ]
  return (
    <section className="min-w-0 lg:col-span-12">
      <ProjectsCard padding={false}>
        <div className="grid grid-cols-2 sm:grid-cols-4">
          {cells.map(({ label, value, href }) => (
            <Link
              key={label}
              href={href}
              className="focus-visible:outline-info border-line flex min-w-0 flex-col items-start gap-2 px-5 py-4 even:border-l focus-visible:outline-2 focus-visible:-outline-offset-2 sm:border-l sm:first:border-l-0"
            >
              <span className="text-fg-muted text-small block truncate">
                {label}
              </span>
              <span
                className={cn(
                  'text-stat block leading-none font-medium tracking-tight tabular-nums',
                  value === 0 ? 'text-fg-subtle' : 'text-fg'
                )}
              >
                {value}
              </span>
            </Link>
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
                    <span className="text-bad shrink-0 text-[11px] font-semibold">
                      {issue.priority}
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted py-1 text-[12.5px]">
            Nothing assigned to you.
          </p>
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
                      <span className="text-fg-muted mt-0.5 flex min-w-0 flex-wrap gap-x-2 text-[11px]">
                        <span>{project.key}</span>
                        <span aria-hidden="true">·</span>
                        <span>{project.status}</span>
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
          <p className="text-fg-muted py-1 text-[12.5px]">
            No active projects.
          </p>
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
                      {report.result ? ` · ${report.result}` : ''}
                    </span>
                  </span>
                  <time
                    suppressHydrationWarning
                    dateTime={new Date(report.submittedAt * 1000).toISOString()}
                    title={new Date(report.submittedAt * 1000).toISOString()}
                    className="text-fg-muted shrink-0 text-[11px] tabular-nums"
                  >
                    {relativeActivity(report.submittedAt, now)}
                  </time>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted py-1 text-[12.5px]">
            Completed Runs and reports will appear here.
          </p>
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
  summary,
  issues,
  projects,
  reports,
}: HomeDashboardProps) {
  const liveDelivery = useLiveDelivery(
    initialScopes ?? [],
    initialNow,
    canViewDelivery && initialScopes !== undefined
  )
  const [activeResult, setActiveResult] = useState(initialActive)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [now, setNow] = useNow(initialNow, initialScopes === undefined)
  const active = activeResult.data?.data ?? EMPTY_ACTIVE_WORK
  const live = liveHomeWork(active, now)
  // Idle polling stays relaxed; focus, visibility, and online events still
  // trigger an immediate refresh.
  const interval = live.length > 0 ? HOME_POLL_ACTIVE_MS : HOME_POLL_IDLE_MS

  useEffect(() => {
    let disposed = false
    let pending = false
    let controller: AbortController | undefined

    async function refresh() {
      if (
        document.hidden ||
        pending ||
        !canViewDelivery ||
        initialScopes !== undefined
      )
        return
      pending = true
      controller = new AbortController()
      try {
        // Home's Live surface must not consume broad Started/offline work.
        const next = await deliveryClient.active(100, controller.signal, true)
        if (disposed) return
        if (next.error) setRefreshFailed(true)
        else if (!next.data) setRefreshFailed(true)
        else {
          const payload = next.data
          const nowSeconds = Math.floor(Date.now() / 1000)
          setActiveResult((previous) => ({
            data: {
              ...payload,
              data: mergeLiveWork(
                previous.data?.data ?? EMPTY_ACTIVE_WORK,
                payload.data,
                nowSeconds
              ),
            },
            error: null,
          }))
          setRefreshFailed(false)
          setNow(nowSeconds)
        }
      } catch {
        if (!disposed) setRefreshFailed(true)
      } finally {
        pending = false
      }
    }

    const onVisible = () => {
      if (!document.hidden) void refresh()
    }
    const onOnline = () => void refresh()
    const onFocus = () => void refresh()
    const timer = window.setInterval(() => void refresh(), interval)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('focus', onFocus)

    return () => {
      disposed = true
      controller?.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('focus', onFocus)
    }
  }, [canViewDelivery, interval, initialScopes, setNow])

  const workingRuns = new Set(
    live.flatMap((item) => (item.run ? [item.run.id] : []))
  ).size
  const runningAgents = live.reduce(
    (count, item) => count + activeAgentCount(item, now),
    0
  )
  const effectiveSummary = {
    ...summary,
    activeRuns: initialScopes === undefined ? workingRuns : summary.activeRuns,
    activeExecutions:
      initialScopes === undefined ? runningAgents : summary.activeExecutions,
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6 pb-[calc(env(safe-area-inset-bottom)+8rem)] lg:grid-cols-12 lg:gap-8">
      <SummaryStrip summary={effectiveSummary} />
      {initialScopes !== undefined ? (
        canViewDelivery ? (
          <LiveDeliverySection {...liveDelivery} variant="embedded" />
        ) : null
      ) : (
        <LiveNow
          result={activeResult}
          canViewDelivery={canViewDelivery}
          now={now}
          refreshFailed={refreshFailed}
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

'use client'

import Link from 'next/link'
import { ProjectMark } from '@/features/projects/project-mark'
import { useCallback } from 'react'
import type {
  AgentSession,
  HomeDashboard as HomeDashboardData,
  HomeRecentWork,
  HomeDashboardIssueSummary,
  HomeDashboardProjectSummary,
} from '@876/projects/contracts'
import {
  ChartBarIcon,
  FolderIcon,
  InboxIcon,
  SignalIcon,
} from '@/components/ui/icons'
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
import { cn } from '../../lib/utils.js'

import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import { formatCompactRelativeTime as relativeActivity } from '@/features/agents/polling/relative-time'
import { AgentSessionRow } from '@/features/agents/agents-page'
import { isLiveSession } from '@/features/agents/presence/adapter'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'

const ISSUE_LIMIT = 5
const PROJECT_LIMIT = 5
const RECENT_WORK_LIMIT = 6
const pollInterval = () => 60_000

type HomeSummary = { mine: number; open: number; dueSoon: number }
export type HomeDashboardProps = {
  canViewDelivery: boolean
  initialSessions: AgentSession[]
  initialNow: number | null
  initialStatus?: 'ok' | 'error'
  summary: HomeSummary
  issues: HomeDashboardIssueSummary[]
  projects: HomeDashboardProjectSummary[]
  recentWork: HomeDashboardRecentWork
}
type HomeDashboardRecentWork = HomeDashboardData['recentWork']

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

function SummaryStrip({ summary }: { summary: HomeSummary }) {
  const cells = [
    { label: 'Mine', value: summary.mine, href: '/issues' },
    { label: 'Open', value: summary.open, href: '/issues' },
    { label: 'Due soon', value: summary.dueSoon, href: '/issues' },
  ]
  return (
    <section className="min-w-0 lg:col-span-12">
      <ProjectsCard padding={false}>
        <div className="divide-divider grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {cells.map(({ label, value, href }) => (
            <div key={label} className="px-card min-w-0 py-5">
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
                    <span className="text-fg text-small block truncate font-medium">
                      {issue.title}
                    </span>
                    <span className="text-fg-muted text-tiny mt-0.5 block truncate">
                      {issue.identifier} · {issue.status}
                      {issue.dueDate
                        ? ` · Due ${new Date(issue.dueDate * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
                        : ''}
                    </span>
                  </span>
                  {issue.priority === 'urgent' || issue.priority === 'high' ? (
                    <span className="text-bad text-tiny shrink-0 font-medium capitalize">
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
  active: AgentSession[]
}) {
  const counts = new Map<string, { runs: Set<string>; agents: Set<string> }>()
  for (const work of active) {
    const entry = counts.get(work.projectId) ?? {
      runs: new Set(),
      agents: new Set(),
    }
    entry.runs.add(work.runId)
    entry.agents.add(work.id)
    counts.set(work.projectId, entry)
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
                      <span className="text-fg text-small block truncate font-medium">
                        {project.name}
                      </span>
                      <span className="text-fg-muted text-tiny mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2">
                        <span>{project.key}</span>
                        {project.status !== 'active' ? (
                          <StatusDot tone="neutral">
                            {project.status}
                          </StatusDot>
                        ) : null}
                      </span>
                      {activity?.runs.size ? (
                        <span className="text-fg-muted text-tiny mt-1 block max-w-full truncate tabular-nums">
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

const OUTCOME_TONES = {
  completed: 'positive',
  partial: 'warning',
  failed: 'negative',
  cancelled: 'neutral',
  killed: 'negative',
} as const

function outcomeLabel(work: HomeRecentWork): string {
  if (work.outcome === 'killed')
    return work.outcomeDetail === 'memory' ? 'killed for memory' : 'killed'
  return work.outcome
}

export function RecentWork({
  recentWork,
  now,
}: {
  recentWork: HomeDashboardRecentWork
  now: number
}) {
  const { items, cancelledBeforeStart } = recentWork
  return (
    <ProjectsSection className="lg:col-span-5">
      <ProjectsSectionHeader
        title="Recently completed"
        href="/reports/runs"
      />
      <ProjectsCard>
        {items.length ? (
          <ul className="divide-line min-w-0 divide-y">
            {items.slice(0, RECENT_WORK_LIMIT).map((work) => (
              <li key={work.executionId} className="min-w-0 py-2.5 first:pt-0">
                <Link
                  href={
                    work.reportId
                      ? `/reports/runs/${work.reportId}`
                      : `/agents?session=${encodeURIComponent(work.executionId)}`
                  }
                  className="focus-visible:outline-info flex min-h-11 min-w-0 items-start gap-2 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="text-fg text-small block truncate font-medium">
                      {work.issueIdentifier} · {work.title}
                    </span>
                    {work.summary ? (
                      <span className="text-fg-muted text-caption mt-0.5 line-clamp-2 block break-words">
                        {work.summary}
                      </span>
                    ) : null}
                    <span className="text-fg-muted text-caption mt-0.5 block truncate">
                      {work.worker ?? 'Unknown worker'}
                      {work.changedPathCount > 0
                        ? ` · ${work.changedPathCount} changed ${work.changedPathCount === 1 ? 'path' : 'paths'}`
                        : ''}
                    </span>
                    {work.changedPaths.length ? (
                      <span className="text-fg-muted text-tiny mt-0.5 block truncate">
                        {work.changedPaths.join(', ')}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <StatusDot tone={OUTCOME_TONES[work.outcome]}>
                      {outcomeLabel(work)}
                    </StatusDot>
                    <time
                      suppressHydrationWarning
                      dateTime={new Date(work.finishedAt * 1000).toISOString()}
                      title={new Date(work.finishedAt * 1000).toISOString()}
                      className="text-fg-muted text-tiny tabular-nums"
                    >
                      {relativeActivity(work.finishedAt, now)}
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
                href="/reports/runs"
                variant="ghost"
                size="sm"
              >
                Browse reports
              </ProjectsButton>
            }
          />
        )}
        {cancelledBeforeStart > 0 ? (
          <p className="text-fg-muted text-tiny mt-2">
            {cancelledBeforeStart} cancelled before start
          </p>
        ) : null}
      </ProjectsCard>
    </ProjectsSection>
  )
}

export function HomeDashboard({
  canViewDelivery,
  initialSessions,
  initialNow,
  initialStatus = 'ok',
  summary,
  issues,
  projects,
  recentWork,
}: HomeDashboardProps) {
  const fetchSnapshot = useCallback(
    async ({
      signal,
    }: LiveSnapshotRequest): Promise<LiveSnapshotResult<AgentSession[]>> => {
      const response = await fetch('/api/agent-sessions?state=live&limit=5', {
        signal,
        cache: 'no-store',
      })
      if (response.status === 401 || response.status === 403)
        return { kind: 'auth', status: response.status }
      if (!response.ok) return { kind: 'error', status: response.status }
      const body = await response.json()
      return {
        kind: 'ok',
        data: body.data.sessions,
        etag: null,
        serverNow: Math.floor(Date.now() / 1000),
      }
    },
    []
  )
  const agents = useLiveSnapshot(
    initialSessions,
    initialNow,
    initialStatus,
    canViewDelivery,
    fetchSnapshot,
    pollInterval
  )
  const liveAgents = agents.data.filter((session) =>
    isLiveSession(session, agents.now)
  )
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12">
      <SummaryStrip summary={summary} />
      <ProjectsSection className="lg:col-span-7">
        <ProjectsSectionHeader
          title="Agents"
          href={canViewDelivery ? '/agents' : undefined}
        />
        {canViewDelivery && liveAgents.length ? (
          <div className="space-y-3">
            {agents.failed || agents.authRequired ? (
              <ProjectsNotice
                title="Agents could not be refreshed"
                description="Showing the last available sessions."
              />
            ) : null}
            <ul className="space-y-3">
              {liveAgents.map((session) => (
                <li key={session.id} className="min-w-0">
                  <AgentSessionRow
                    session={session}
                    now={agents.now}
                    projectName={
                      projects.find(
                        (project) => project.id === session.projectId
                      )?.name
                    }
                    onSelect={(id) => {
                      window.location.href = `/agents?session=${encodeURIComponent(id)}`
                    }}
                  />
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ProjectsCard>
            {agents.failed || agents.authRequired ? (
              <ProjectsNotice
                title="Agents could not be refreshed"
                description="Showing the last available sessions."
              />
            ) : null}
            {!canViewDelivery ? (
              <p>Agent activity is not available for this workspace.</p>
            ) : !agents.failed ? (
              <ProjectsEmptyState
                icon={<SignalIcon />}
                title="No agents running."
                description="Active agent sessions will appear here."
              />
            ) : null}
          </ProjectsCard>
        )}
      </ProjectsSection>
      <MyWork issues={issues} />
      <ActiveProjects projects={projects} active={agents.data} />
      <RecentWork recentWork={recentWork} now={agents.now} />
    </div>
  )
}

'use client'

import { recentWorkDescription } from './recent-work-description.js'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ProjectMark } from '@/features/projects/project-mark'
import { useCallback } from 'react'
import type {
  AgentSession,
  MyWork,
  MyWorkAgentIssue,
  MyWorkIssue,
  HomeDashboard as HomeDashboardData,
  HomeRecentWork,
  HomeDashboardProjectSummary,
} from '@876/projects/contracts'
import {
  ChartBarIcon,
  CheckCircle2,
  ChevronRight,
  FolderIcon,
  SignalIcon,
} from '@/components/ui/icons'
import {
  resolveAiIdentity,
  resolveModelLogoKey,
} from '@876/projects/shared/ai-branding/identity'
import { ModelName } from '@/ai/catalog/model-name'
import { HarnessMark } from '@/features/agents/presence/harness-mark'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@/design-system/primitives/avatar'
import { Badge } from '@/design-system/primitives/badge'
import { formatDate } from '@876/projects/shared/core/lib/timestamps'
import { InsightGrid } from '@/design-system/insights'
import {
  HeadlineTile,
  countTileProps,
  sumTileProps,
} from '@/features/projects/components/headline-tile'
import {
  headlineMetric,
  metricCount,
  type HeadlineMetrics,
} from '@/features/projects/headline-metrics'
import type { MyWorkResult } from '@/types/issues'

import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import { formatCompactRelativeTime as relativeActivity } from '@/features/agents/polling/relative-time'
import { AgentSessionRow } from '@/features/agents/agents-page'
import { isLiveSession } from '@/features/agents/presence/adapter'
import { stripReasoningEffortSuffix } from '@/features/agents/presence/identity'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'
import { Card, CardContent } from '@/design-system/data/card'
import { Section, SectionHeader } from '@/components/patterns/section'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/design-system/data/empty'
import { buttonVariants } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'

const ISSUE_LIMIT = 5
const PROJECT_LIMIT = 5
const RECENT_WORK_LIMIT = 5
const pollInterval = () => 60_000

export type HomeDashboardProps = {
  canViewDelivery: boolean
  initialSessions: AgentSession[]
  initialNow: number | null
  initialStatus?: 'ok' | 'error'
  metrics: HomeHeadlineMetrics
  myWork: MyWorkResult
  projects: HomeDashboardProjectSummary[]
  recentWork: HomeDashboardRecentWork
}
type HomeDashboardRecentWork = HomeDashboardData['recentWork']

export type HomeHeadlineMetrics = {
  user: HeadlineMetrics
  organization: HeadlineMetrics
  /** The organization's failed Executions today. */
  organizationToday: HeadlineMetrics
}

function HomeHeadline({ metrics }: { metrics: HomeHeadlineMetrics }) {
  const { user, organization } = metrics
  const inProgress = metricCount(headlineMetric(user, 'issues-in-progress'))
  const blocked = headlineMetric(user, 'issues-blocked')
  const overdue = headlineMetric(user, 'issues-overdue')
  const attention = sumTileProps([blocked, overdue], 'needs attention')
  const needs =
    attention.state.kind === 'ready' ? BigInt(attention.value ?? 0) : 0n
  const blockedCount = metricCount(blocked) ?? 0n
  const overdueCount = metricCount(overdue) ?? 0n
  const running = metricCount(
    headlineMetric(organization, 'executions-running')
  )
  const queued = metricCount(headlineMetric(organization, 'executions-queued'))
  const fleet = [
    running === null ? null : `${running} running`,
    queued === null ? null : `${queued} queued`,
  ]
    .filter(Boolean)
    .join(' · ')
  const open = headlineMetric(user, 'issues-open')
  return (
    <section aria-label="Headline insights" className="min-w-0 lg:col-span-12">
      <InsightGrid className="grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 [&>[data-size=standard]]:col-span-1">
        <HeadlineTile
          title="My open work"
          {...countTileProps(open, 'open work')}
          context={
            inProgress === null ? undefined : `${inProgress} in progress`
          }
          href="/my-work"
        />
        <HeadlineTile
          title="Needs attention"
          {...attention}
          tone={needs > 0n ? 'warning' : undefined}
          context={
            needs > 0n
              ? [
                  blockedCount > 0n ? `${blockedCount} blocked` : null,
                  overdueCount > 0n ? `${overdueCount} overdue` : null,
                ]
                  .filter(Boolean)
                  .join(', ')
              : undefined
          }
          href="/issues?view=mine"
        />
        <HeadlineTile
          title="Due this week"
          {...countTileProps(
            headlineMetric(user, 'issues-due-soon'),
            'due work'
          )}
          href="/issues?view=mine"
        />
        <HeadlineTile
          title="Active agents"
          {...countTileProps(
            headlineMetric(organization, 'executions-running'),
            'agents'
          )}
          context={fleet || undefined}
          href="/agents"
        />
      </InsightGrid>
    </section>
  )
}

type HomeWorkRow = MyWorkIssue | MyWorkAgentIssue

function homeWorkRows(myWork: MyWork): HomeWorkRow[] {
  const rows: HomeWorkRow[] = myWork.assigned.items.slice(0, ISSUE_LIMIT)
  const seen = new Set(rows.map((row) => row.id))
  for (const item of myWork.agentWork.items) {
    if (rows.length >= ISSUE_LIMIT) break
    if (!seen.has(item.id)) rows.push(item)
  }
  return rows
}

const STATUS_CATEGORY_LABEL: Record<MyWorkIssue['statusCategory'], string> = {
  backlog: 'Backlog',
  unstarted: 'Not started',
  started: 'In progress',
}

function MyWorkBody({ myWork }: { myWork: MyWorkResult }) {
  if (myWork.error)
    return (
      <Callout tone="negative" role="alert" label="My work could not be loaded">
        {myWork.error.message}
      </Callout>
    )
  const data = myWork.data
  if (!data.modules.issues)
    return (
      <p className="text-fg-muted text-small">
        Issues are turned off for this organization.
      </p>
    )
  const failure = data.sectionErrors.assigned
  if (failure)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Assigned work could not be loaded"
      >
        {failure.message}
      </Callout>
    )
  const rows = homeWorkRows(data)
  if (rows.length === 0)
    return (
      <p className="text-fg-muted text-small">
        {data.created.items.length || data.agentWork.items.length
          ? "Nothing assigned to you. Your agents' work is on My Work."
          : 'Nothing assigned to you.'}
      </p>
    )
  return (
    <ul className="divide-line divide-y">
      {rows.map((issue) => (
        <li key={issue.id}>
          <Link
            href={`/issues/${encodeURIComponent(issue.identifier)}`}
            className="focus-visible:outline-info flex min-h-11 min-w-0 items-center gap-3 rounded-sm py-2 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span className="text-fg-muted text-caption shrink-0 font-mono">
              {issue.identifier}
            </span>
            <span className="text-fg text-small min-w-0 flex-1 truncate font-medium">
              {issue.title}
            </span>
            {issue.projectKey ? (
              <span className="text-fg-muted text-caption shrink-0 font-mono">
                {issue.projectKey}
              </span>
            ) : null}
            <span className="text-fg-muted text-caption shrink-0">
              {issue.dueDate === null
                ? STATUS_CATEGORY_LABEL[issue.statusCategory]
                : `Due ${formatDate(issue.dueDate)}`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function MyWorkSection({ myWork }: { myWork: MyWorkResult }) {
  return (
    <Section className="lg:col-span-5">
      <SectionHeader title="My work" href="/my-work" />
      <Card>
        <CardContent>
          <MyWorkBody myWork={myWork} />
        </CardContent>
      </Card>
    </Section>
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
    <Section className="lg:col-span-7">
      <SectionHeader title="Projects" href="/projects" />
      <Card>
        <CardContent>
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
                        <span className="text-fg-muted text-caption mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2">
                          <span>{project.key}</span>
                          {project.status !== 'active' ? (
                            <Badge variant="dot" tone="neutral">
                              {project.status}
                            </Badge>
                          ) : null}
                        </span>
                        {activity?.runs.size ? (
                          <span className="text-fg-muted text-caption mt-1 block max-w-full truncate tabular-nums">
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
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">{<FolderIcon />}</EmptyMedia>
                <EmptyTitle>No active projects</EmptyTitle>
                <EmptyDescription>
                  Projects you can access will appear here.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                {
                  <Link
                    href={'/projects/new'}
                    className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                  >
                    New project
                  </Link>
                }
              </EmptyContent>
            </Empty>
          )}
        </CardContent>
      </Card>
    </Section>
  )
}

function personInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return `${parts[0]![0] ?? ''}${parts[parts.length - 1]![0] ?? ''}`.toUpperCase()
}

function RecentWorkFooter({ work }: { work: HomeRecentWork }) {
  const eyebrow = work.issueIdentifier ?? work.projectKey
  const modelLabel = work.model
    ? stripReasoningEffortSuffix(work.model.name).model || work.model.name
    : null
  const modelKey = work.model
    ? stripReasoningEffortSuffix(work.model.key).model || work.model.key
    : null
  const modelIconKey = work.model
    ? (resolveModelLogoKey({ model: modelKey ?? work.model.key }) ??
      resolveModelLogoKey({ model: modelLabel ?? work.model.name }))
    : null
  const harnessIconKey = work.harness
    ? resolveAiIdentity({ harness: work.harness.key }).harness.iconKey
    : null

  const hasAttribution = Boolean(modelLabel)
  const hasAfterIssue = Boolean(work.person || hasAttribution)
  const hasLeading = Boolean(eyebrow || hasAfterIssue)
  const hasTrailing = work.changedPathCount > 0
  if (!hasLeading && !hasTrailing) return null

  return (
    <div className="text-fg-muted mt-2 flex min-w-0 items-center justify-between gap-2 text-xs">
      <div className="flex min-w-0 items-center gap-1.5">
        {eyebrow ? (
          <span className="shrink-0 font-mono font-medium">{eyebrow}</span>
        ) : null}
        {eyebrow && hasAfterIssue ? <span aria-hidden="true">·</span> : null}
        {work.person ? (
          <span
            role="img"
            aria-label={work.person.name}
            title={work.person.name}
            className="relative z-10 inline-flex shrink-0 items-center"
          >
            <Avatar className="ring-card size-[18px] ring-1">
              {work.person.avatar ? (
                <AvatarImage src={work.person.avatar} alt="" />
              ) : null}
              <AvatarFallback aria-hidden="true" className="text-[0.5rem]">
                {personInitials(work.person.name)}
              </AvatarFallback>
            </Avatar>
          </span>
        ) : null}
        {modelLabel ? (
          <span className="relative z-10 min-w-0 font-medium">
            <ModelName
              modelKey={modelKey}
              rawModelIdentifier={work.model?.key ?? modelLabel}
              name={modelLabel}
              iconKey={modelIconKey}
              showEffort={false}
              size={14}
              afterIcon={
                work.harness ? (
                  <HarnessMark
                    iconKey={harnessIconKey}
                    name={work.harness.name}
                  />
                ) : null
              }
            />
          </span>
        ) : null}
      </div>
      {hasTrailing ? (
        <span className="bg-filled text-fg-muted inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] font-medium tabular-nums">
          {work.changedPathCount}{' '}
          {work.changedPathCount === 1 ? 'file' : 'files'}
        </span>
      ) : null}
    </div>
  )
}

export function RecentWork({
  recentWork,
  now,
}: {
  recentWork: HomeDashboardRecentWork
  now: number
}) {
  const { items } = recentWork
  return (
    <Section className="lg:col-span-5">
      <SectionHeader title="Recently completed" href="/reports/runs" />
      <Card>
        <CardContent className={items.length ? 'p-2 sm:p-2.5' : undefined}>
          {items.length ? (
            <ul className="divide-line/60 min-w-0 divide-y">
              {items.slice(0, RECENT_WORK_LIMIT).map((work) => {
                const description = recentWorkDescription(work)
                return (
                  <li
                    key={work.executionId}
                    className="min-w-0 py-1 first:pt-0 last:pb-0"
                  >
                    <div className="group hover:bg-filled/60 relative min-h-11 min-w-0 rounded-xl px-3 py-2.5 transition-colors">
                      <div className="flex min-w-0 items-start gap-2">
                        <CheckCircle2
                          aria-hidden
                          className="text-good mt-0.5 size-4 shrink-0"
                        />
                        <Link
                          href={
                            work.reportId
                              ? `/reports/runs/${work.reportId}`
                              : `/agents?session=${encodeURIComponent(work.executionId)}`
                          }
                          className="text-fg focus-visible:outline-info line-clamp-2 min-w-0 flex-1 rounded-sm text-sm leading-snug font-semibold break-words group-hover:underline after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2"
                        >
                          {work.title}
                        </Link>
                        <span className="flex shrink-0 items-center gap-1 pt-0.5 text-xs">
                          <time
                            suppressHydrationWarning
                            dateTime={new Date(
                              work.finishedAt * 1000
                            ).toISOString()}
                            title={new Date(
                              work.finishedAt * 1000
                            ).toISOString()}
                            className="text-fg-muted tabular-nums"
                          >
                            {relativeActivity(work.finishedAt, now)}
                          </time>
                          <ChevronRight
                            aria-hidden
                            className="text-fg-muted/50 group-hover:text-fg-muted size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5"
                          />
                        </span>
                      </div>
                      {description ? (
                        <p className="text-fg-muted mt-1 line-clamp-1 text-xs leading-relaxed break-words">
                          {description}
                        </p>
                      ) : null}
                      <RecentWorkFooter work={work} />
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">{<ChartBarIcon />}</EmptyMedia>
                <EmptyTitle>No completed runs yet</EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                <Link
                  href="/reports/runs"
                  className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                >
                  Browse execution reports
                </Link>
              </EmptyContent>
            </Empty>
          )}
        </CardContent>
      </Card>
    </Section>
  )
}

export function HomeDashboard({
  canViewDelivery,
  initialSessions,
  initialNow,
  initialStatus = 'ok',
  metrics,
  myWork,
  projects,
  recentWork,
}: HomeDashboardProps) {
  const router = useRouter()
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
      router.refresh()
      return {
        kind: 'ok',
        data: body.data.sessions,
        etag: null,
        serverNow: Math.floor(Date.now() / 1000),
      }
    },
    [router]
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
    <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-12">
      <HomeHeadline metrics={metrics} />
      <Section className="lg:col-span-7">
        <SectionHeader
          title="Agents"
          href={canViewDelivery ? '/agents' : undefined}
        />
        {canViewDelivery && liveAgents.length ? (
          <div className="space-y-3">
            {agents.failed || agents.authRequired ? (
              <Callout
                tone="negative"
                role="alert"
                label="Agents could not be refreshed"
              >
                Showing the last available sessions.
              </Callout>
            ) : null}
            <ul className="space-y-1">
              {liveAgents.map((session) => (
                <AgentSessionRow
                  key={session.id}
                  session={session}
                  now={agents.now}
                  projectName={
                    projects.find((project) => project.id === session.projectId)
                      ?.name
                  }
                  onSelect={(id) => {
                    window.location.href = `/agents?session=${encodeURIComponent(id)}`
                  }}
                />
              ))}
            </ul>
          </div>
        ) : (
          <Card>
            <CardContent>
              {agents.failed || agents.authRequired ? (
                <Callout
                  tone="negative"
                  role="alert"
                  label="Agents could not be refreshed"
                >
                  Showing the last available sessions.
                </Callout>
              ) : null}
              {!canViewDelivery ? (
                <p>Agent activity is not available for this workspace.</p>
              ) : !agents.failed ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">{<SignalIcon />}</EmptyMedia>
                    <EmptyTitle>No agents running.</EmptyTitle>
                    <EmptyDescription>
                      Active agent sessions will appear here.
                    </EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : null}
            </CardContent>
          </Card>
        )}
      </Section>
      <MyWorkSection myWork={myWork} />
      <ActiveProjects projects={projects} active={agents.data} />
      <RecentWork recentWork={recentWork} now={agents.now} />
    </div>
  )
}

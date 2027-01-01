'use client'

import { RecentlyCompletedCard } from './recently-completed-card.js'

import Link from 'next/link'
import { ProjectMark } from '@/design-system/primitives/project-mark'
import type { ReactNode } from 'react'
import type {
  MyWork,
  MyWorkAgentIssue,
  MyWorkIssue,
  RecentlyCompleted,
  HomeDashboardProjectSummary,
} from '@876/projects/contracts'
import { FolderIcon, RefreshCw, SignalIcon } from '@/components/ui/icons'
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
import { issuesHref } from '@/features/projects/issues/issue-links'
import type { MyWorkResult } from '@/types/issues'

import { HomeAgentCard } from './home-agent-card.js'
import { useLiveAgents, type AgentsSeed } from './live-agents.js'
import { PersonCards } from '@/features/agents/fleet/person-cards'
import {
  groupOrchestratorsByPerson,
  isLiveOrchestrator,
} from '@/features/agents/presence/live-adapter'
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

/** A compact, quiet failure for one Home region; the page notice says why. */
function RegionUnavailable({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="text-small text-fg-muted flex items-center gap-1.5"
    >
      <RefreshCw aria-hidden="true" className="size-4 shrink-0" />
      {children}
    </p>
  )
}

const ISSUE_LIMIT = 5
const PROJECT_LIMIT = 5
const AGENT_CARD_LIMIT = 5

export type HomeHeadlineMetrics = {
  user: HeadlineMetrics
  organization: HeadlineMetrics
}

export function HomeHeadline({ metrics }: { metrics: HomeHeadlineMetrics }) {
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
    <section aria-label="Headline insights" className="min-w-0">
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
          href={issuesHref('mine')}
        />
        <HeadlineTile
          title="Due this week"
          {...countTileProps(
            headlineMetric(user, 'issues-due-soon'),
            'due work'
          )}
          href={issuesHref('mine')}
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
    return <RegionUnavailable>My work is unavailable.</RegionUnavailable>
  const data = myWork.data
  if (!data.modules.issues)
    return (
      <p className="text-fg-muted text-small">
        Issues are turned off for this organization.
      </p>
    )
  const failure = data.sectionErrors.assigned
  if (failure)
    return <RegionUnavailable>Assigned work is unavailable.</RegionUnavailable>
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

export function MyWorkSection({ myWork }: { myWork: MyWorkResult }) {
  return (
    <Section>
      <SectionHeader title="My work" href="/my-work" />
      <Card>
        <CardContent>
          <MyWorkBody myWork={myWork} />
        </CardContent>
      </Card>
    </Section>
  )
}

export function ActiveProjects({
  projects,
  seed,
}: {
  projects: HomeDashboardProjectSummary[]
  seed: AgentsSeed
}) {
  const active = useLiveAgents(seed).data.filter(isLiveOrchestrator)
  const counts = new Map<string, { runs: Set<string>; agents: Set<string> }>()
  for (const work of active) {
    const projectId =
      typeof work.project === 'string' ? work.project : work.project.id
    const entry = counts.get(projectId) ?? {
      runs: new Set(),
      agents: new Set(),
    }
    entry.runs.add(work.run)
    entry.agents.add(work.id)
    counts.set(projectId, entry)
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
    <Section>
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

export function AgentsSection({
  canViewDelivery,
  seed,
  projects,
  viewer = { id: '' },
}: {
  canViewDelivery: boolean
  seed: AgentsSeed
  projects: HomeDashboardProjectSummary[]
  viewer?: { id: string; name?: string | null; avatar?: string | null }
}) {
  const agents = useLiveAgents(seed)
  const people = groupOrchestratorsByPerson(
    agents.data.filter(isLiveOrchestrator),
    viewer,
    AGENT_CARD_LIMIT
  )
  return (
    <Section>
      <SectionHeader
        title="Agents"
        href={canViewDelivery ? '/agents' : undefined}
      />
      {canViewDelivery && people.length ? (
        <div className="space-y-3">
          {agents.failed || agents.authRequired ? (
            <RegionUnavailable>
              Agents could not be refreshed. Showing the last available
              sessions.
            </RegionUnavailable>
          ) : null}
          <div className="space-y-6">
            {people.map((person) => (
              <PersonCards
                key={person.id}
                label={person.label}
                avatar={person.avatar}
                running={person.running}
                stalled={person.stalled}
                places={person.projects.map(({ id, keyPrefix, runs }) => ({
                  id,
                  project:
                    projects.find((project) => project.id === id)?.name ??
                    keyPrefix,
                  cards: runs.map(({ key, orchestrators }) => (
                    <HomeAgentCard
                      key={key}
                      orchestrators={orchestrators}
                      now={agents.now}
                      onSelect={(sessionId) => {
                        window.location.href = `/agents?session=${encodeURIComponent(sessionId)}`
                      }}
                    />
                  )),
                }))}
              />
            ))}
          </div>
        </div>
      ) : (
        <Card>
          <CardContent>
            {agents.failed || agents.authRequired ? (
              <RegionUnavailable>Agents are unavailable.</RegionUnavailable>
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
  )
}

export function HomeRecentlyCompleted({
  initial,
  seed,
}: {
  initial: RecentlyCompleted
  seed: AgentsSeed
}) {
  const { now } = useLiveAgents(seed)
  return (
    <RecentlyCompletedCard key={initial.scope} initial={initial} now={now} />
  )
}

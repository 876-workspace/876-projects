'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { Result } from '@876/projects'
import type {
  ActiveDeliveryWork,
  ActiveDeliveryWorkList,
  AgentExecutionReportSummary,
  HomeDashboardIssueSummary,
  HomeDashboardProjectSummary,
} from '@876/projects/contracts'
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle,
  ChevronDown,
  Clock,
  User,
  Users,
  XCircle,
} from '@876/ui/icons'
import { AppError } from '@876/ui/app-error'
import { cn } from '@876/core/utils'
import { AiMark } from '@/features/delivery/components/ai-mark'
import { resolveExecutionAttribution } from '@/features/delivery/lib/execution-attribution'

import { deliveryClient } from '@/lib/client/delivery'
import {
  activeAgentCount,
  executionTopologyLabel,
  relativeActivity,
  resolveHomePresence,
  sortHomeActiveWork,
  subAgents,
  type HomePresence,
} from './live-presence'

const HOME_POLL_ACTIVE_MS = 5_000
const HOME_POLL_IDLE_MS = 25_000
const ISSUE_LIMIT = 5
const PROJECT_LIMIT = 5
const OUTCOME_LIMIT = 6
const EMPTY_ACTIVE_WORK: ActiveDeliveryWork[] = []

const PRESENCE_LABEL: Record<HomePresence, string> = {
  live: 'LIVE',
  recent: 'Recent',
  idle: 'Idle',
  stale: 'Stale',
  offline: 'Offline',
}

const PRESENCE_STYLE: Record<HomePresence, { dot: string; badge: string }> = {
  live: {
    dot: 'bg-emerald-500 motion-safe:animate-pulse motion-reduce:animate-none',
    badge: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
  recent: {
    dot: 'bg-sky-500',
    badge: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  idle: {
    dot: 'bg-muted-foreground/60',
    badge: 'bg-muted text-muted-foreground',
  },
  stale: {
    dot: 'bg-amber-600',
    badge: 'bg-amber-500/10 text-amber-800 dark:text-amber-300',
  },
  offline: {
    dot: 'bg-muted-foreground/60',
    badge: 'bg-muted text-muted-foreground',
  },
}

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
  summary: HomeSummary
  issues: HomeDashboardIssueSummary[]
  projects: HomeDashboardProjectSummary[]
  outcomes: AgentExecutionReportSummary[]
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

function sectionClass(className?: string) {
  return cn(
    'min-w-0 border-t border-border/70 pt-5 lg:border-0 lg:pt-0',
    className
  )
}

function SectionHeading({
  title,
  href,
  detail,
}: {
  title: string
  href?: string
  detail?: string
}) {
  return (
    <div className="mb-3 flex min-w-0 items-baseline justify-between gap-3">
      <div className="flex min-w-0 items-baseline gap-2">
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        {detail ? (
          <span className="text-muted-foreground truncate text-xs">
            {detail}
          </span>
        ) : null}
      </div>
      {href ? (
        <Link
          href={href}
          className="text-muted-foreground hover:text-foreground shrink-0 text-xs font-medium"
        >
          See all
        </Link>
      ) : null}
    </div>
  )
}

function ActivityAge({ at, now }: { at: number; now: number }) {
  return (
    <span className="text-muted-foreground text-xs tabular-nums">
      {relativeActivity(at, now)}
    </span>
  )
}

function ProgressMini({ item }: { item: ActiveDeliveryWork }) {
  const { total, completed, inProgress, blocked } = {
    total: item.taskCounts.total,
    completed: item.taskCounts.completed,
    inProgress: item.taskCounts.inProgress,
    blocked: item.taskCounts.blocked,
  }
  if (total === 0) return null
  const percentage = Math.min(100, Math.round((completed / total) * 100))
  return (
    <div className="mt-2 flex min-w-0 items-center gap-2">
      <div
        className="bg-muted h-1.5 min-w-12 flex-1 overflow-hidden rounded-full"
        role="progressbar"
        aria-label={`${completed} of ${total} tasks complete`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={completed}
      >
        <div
          className="h-full rounded-full bg-emerald-500 transition-[width]"
          style={{ width: `${percentage}%` }}
        />
      </div>
      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
        {completed}/{total}
        {inProgress ? ` · ${inProgress} active` : ''}
        {blocked ? ` · ${blocked} blocked` : ''}
      </span>
    </div>
  )
}

function AgentIdentity({
  execution,
  now,
  primary = false,
}: {
  execution: ActiveDeliveryWork['orchestrator']
  now: number
  primary?: boolean
}) {
  if (!execution) return null
  const attribution = resolveExecutionAttribution(execution)
  const { harness, model } = attribution
  const reasoningEffort = attribution.reasoningEffort
    ? `${attribution.reasoningEffort[0]?.toLocaleUpperCase()}${attribution.reasoningEffort.slice(1)}`
    : null
  const live =
    execution.status === 'running' &&
    execution.presence?.state === 'live' &&
    execution.presence.expiresAt !== null &&
    execution.presence.expiresAt >= now
  const stateLabel =
    execution.status === 'queued' ? 'Queued' : live ? 'Live' : 'Last active'
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden="true"
        className={cn(
          'size-2 shrink-0 rounded-full',
          live
            ? 'bg-emerald-500'
            : execution.status === 'queued'
              ? 'bg-sky-500'
              : 'bg-muted-foreground/60'
        )}
      />
      <AiMark
        iconKey={harness.iconKey}
        name={harness.name}
        className="size-4"
      />
      <span
        className="min-w-0 truncate text-sm font-medium"
        title={harness.name}
      >
        {harness.name}
      </span>
      <span className="text-muted-foreground min-w-0 truncate text-xs">
        {model.name} {reasoningEffort ? `· ${reasoningEffort} ` : ''}·{' '}
        {primary ? 'Orchestrator' : attribution.role.replace(/-/g, ' ')} ·{' '}
        {stateLabel}
      </span>
      <ActivityAge at={execution.lastActivityAt} now={now} />
    </div>
  )
}

function LiveWorkRow({ item, now }: { item: ActiveDeliveryWork; now: number }) {
  const presence = resolveHomePresence(item, now)
  const agents = subAgents(item)
  const pattern = item.run?.executionPattern
  const liveLead = item.activeExecutions.find(
    (execution) =>
      execution.status === 'running' && execution.presence?.state === 'live'
  )
  const liveOrchestrator =
    item.orchestrator?.status === 'running' &&
    item.orchestrator.presence?.state === 'live'
      ? item.orchestrator
      : null
  const runningOrchestrator =
    item.orchestrator?.status === 'running' ||
    item.orchestrator?.status === 'queued'
      ? item.orchestrator
      : null
  const runningExecution = item.activeExecutions.find(
    (execution) => execution.status === 'running'
  )
  const queuedExecution = item.activeExecutions.find(
    (execution) => execution.status === 'queued'
  )
  const leadAgent =
    pattern === 'orchestrated'
      ? (liveOrchestrator ??
        runningOrchestrator ??
        liveLead ??
        runningExecution ??
        queuedExecution)
      : (liveLead ?? runningExecution ?? queuedExecution)
  const topologyLabel = executionTopologyLabel(item, now)
  const lastActivity = item.presence?.lastActivityAt ?? item.latestActivity.at
  return (
    <li className="border-border/60 border-b last:border-b-0">
      <details className="group">
        <summary className="flex min-h-16 cursor-pointer list-none items-start gap-3 py-3 [&::-webkit-details-marker]:hidden">
          <span
            aria-label={PRESENCE_LABEL[presence]}
            className={cn(
              'mt-1.5 size-2.5 shrink-0 rounded-full',
              PRESENCE_STYLE[presence].dot
            )}
          />
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                {item.project.key}
              </span>
              {item.phase ? (
                <>
                  <span className="text-muted-foreground text-xs">·</span>
                  <Link
                    href={`/phases/${item.phase.id}`}
                    className="min-w-0 truncate text-xs font-medium"
                    title={item.phase.name}
                  >
                    {item.phase.name}
                  </Link>
                </>
              ) : (
                <>
                  <span className="text-muted-foreground text-xs">·</span>
                  <span className="text-muted-foreground text-xs">
                    No Phase
                  </span>
                </>
              )}
              <span className="text-muted-foreground text-xs">·</span>
              {item.cycle ? (
                <Link
                  href={`/cycles/${item.cycle.id}`}
                  className="min-w-0 truncate text-xs underline underline-offset-4"
                  title={item.cycle.name}
                >
                  {item.cycle.name}
                </Link>
              ) : (
                <span className="min-w-0 truncate text-xs">
                  No cycle assigned
                </span>
              )}
              <span className="text-muted-foreground text-xs">·</span>
              <span className="text-xs font-semibold">
                {item.issue.identifier}
              </span>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold',
                  PRESENCE_STYLE[presence].badge
                )}
              >
                {PRESENCE_LABEL[presence]}
              </span>
              <ActivityAge at={lastActivity} now={now} />
            </span>
            <span className="mt-1 line-clamp-2 block text-sm leading-5 font-medium break-words">
              {item.issue.title}
            </span>
            <span className="text-muted-foreground mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span className="min-w-0 break-words">{topologyLabel}</span>
              {item.currentStep && (item.stepProgress?.total ?? 0) <= 1 ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="min-w-0 break-words">
                    {item.currentStep.title}
                  </span>
                </>
              ) : null}
            </span>
            <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              {leadAgent ? (
                <AgentIdentity
                  execution={leadAgent}
                  now={now}
                  primary={leadAgent.id === item.orchestrator?.id}
                />
              ) : null}
              {activeAgentCount(item, now) > 0 ? (
                <span className="text-muted-foreground inline-flex items-center gap-1">
                  <Users className="size-3.5" aria-hidden="true" />
                  {activeAgentCount(item, now)}{' '}
                  {pattern === 'parallel' ? 'workers' : 'agents'} executing
                </span>
              ) : null}
            </span>
            {pattern !== 'direct' && agents.length ? (
              <span
                aria-label="Subagents running"
                className="text-muted-foreground mt-1 flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-xs"
              >
                <span className="font-medium">
                  Subagents ({agents.length}):
                </span>
                {agents.map((agent) => {
                  const attribution = resolveExecutionAttribution(agent)
                  const isLive =
                    agent.status === 'running' &&
                    agent.presence?.state === 'live' &&
                    agent.presence.expiresAt !== null &&
                    agent.presence.expiresAt >= now
                  const state =
                    agent.status === 'queued'
                      ? 'queued'
                      : isLive
                        ? 'live'
                        : 'last active'
                  return (
                    <span key={agent.id} className="min-w-0 truncate">
                      {attribution.harness.name} · {attribution.model.name} ·{' '}
                      {state}
                    </span>
                  )
                })}
              </span>
            ) : null}
            <ProgressMini item={item} />
          </span>
          <ChevronDown
            aria-hidden="true"
            className="text-muted-foreground mt-1 size-4 shrink-0 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="ml-5 space-y-3 pb-4 pl-3">
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Link
              href={`/issues/${item.issue.identifier}`}
              className="inline-flex min-h-11 items-center text-sm font-medium text-sky-700 underline-offset-4 hover:underline dark:text-sky-300"
            >
              View Issue <ArrowRight className="ml-1 size-3.5" />
            </Link>
            {item.run ? (
              <Link
                href={`/delivery/runs/${item.run.id}`}
                className="inline-flex min-h-11 items-center text-sm font-medium text-sky-700 underline-offset-4 hover:underline dark:text-sky-300"
              >
                View Run <ArrowRight className="ml-1 size-3.5" />
              </Link>
            ) : null}
            {item.phase ? (
              <Link
                href={`/phases/${item.phase.id}`}
                className="inline-flex min-h-11 items-center text-sm font-medium text-sky-700 underline-offset-4 hover:underline dark:text-sky-300"
              >
                View Phase <ArrowRight className="ml-1 size-3.5" />
              </Link>
            ) : null}
            <Link
              href={`/projects/${item.project.id}`}
              className="inline-flex min-h-11 items-center text-sm font-medium text-sky-700 underline-offset-4 hover:underline dark:text-sky-300"
            >
              View Project <ArrowRight className="ml-1 size-3.5" />
            </Link>
          </div>
          {pattern === 'orchestrated' && item.orchestrator ? (
            <div>
              <p className="text-muted-foreground mb-1 text-[0.6875rem] font-semibold tracking-wide uppercase">
                Orchestrator
              </p>
              <AgentIdentity execution={item.orchestrator} now={now} primary />
            </div>
          ) : null}
          {pattern === 'direct' && leadAgent ? (
            <div>
              <p className="text-muted-foreground mb-1 text-[0.6875rem] font-semibold tracking-wide uppercase">
                Agent
              </p>
              <AgentIdentity execution={leadAgent} now={now} />
            </div>
          ) : null}
          {pattern !== 'direct' && agents.length ? (
            <div>
              <p className="text-muted-foreground mb-1 text-[0.6875rem] font-semibold tracking-wide uppercase">
                {pattern === 'parallel' ? 'Parallel workers' : 'Agents'}
              </p>
              <ul className="space-y-1.5">
                {agents.map((agent) => (
                  <li key={agent.id}>
                    <AgentIdentity execution={agent} now={now} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {item.run?.baseRevision || item.branch ? (
            <div className="grid min-w-0 gap-2 text-xs sm:grid-cols-2">
              {item.run?.baseRevision ? (
                <p className="min-w-0 break-all">
                  <span className="text-muted-foreground">Base: </span>
                  {item.run.baseRevision}
                </p>
              ) : null}
              {item.branch ? (
                <p className="min-w-0 break-all">
                  <span className="text-muted-foreground">Branch: </span>
                  {item.branch}
                </p>
              ) : null}
            </div>
          ) : null}
          {item.developmentLinks.length ? (
            <ul className="flex flex-wrap gap-x-4 gap-y-2">
              {item.developmentLinks.map((link) => (
                <li key={link.id}>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 max-w-full items-center text-xs font-medium break-all text-sky-700 underline-offset-4 hover:underline dark:text-sky-300"
                  >
                    {link.label ?? link.kind}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </details>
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
  const liveItems = items.filter(
    (item) => resolveHomePresence(item, now) === 'live'
  )
  const sorted = sortHomeActiveWork(items, now)
  const activeRunCount = new Set(
    items.flatMap((item) => (item.run ? [item.run.id] : []))
  ).size
  const agentCount = liveItems.reduce(
    (count, item) => count + activeAgentCount(item, now),
    0
  )
  const interval = items.length > 0 ? HOME_POLL_ACTIVE_MS : HOME_POLL_IDLE_MS

  return (
    <section
      id="live-now"
      className={sectionClass('order-1 lg:col-span-8 lg:row-span-2')}
    >
      <SectionHeading
        title="Live & active work"
        href={canViewDelivery ? '/delivery' : undefined}
        detail={
          canViewDelivery
            ? `${agentCount} live ${agentCount === 1 ? 'agent' : 'agents'} · ${activeRunCount}${result.data?.has_more ? '+' : ''} active ${activeRunCount === 1 ? 'Run' : 'Runs'}`
            : undefined
        }
      />
      {result.error ? (
        <AppError
          title="Live work could not be loaded"
          error={result.error}
          variant="banner"
        />
      ) : null}
      {refreshFailed && items.length ? (
        <p role="status" className="text-muted-foreground mb-2 text-xs">
          Could not refresh. Showing the latest available activity.
        </p>
      ) : null}
      {!canViewDelivery ? (
        <p className="text-muted-foreground text-sm">
          Live delivery activity is not available for this workspace.
        </p>
      ) : sorted.length === 0 && !result.error ? (
        <p className="text-muted-foreground py-2 text-sm">
          No active Runs or agents right now.
        </p>
      ) : (
        <ul className="divide-border/60 divide-y">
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
    </section>
  )
}

function SummaryStrip({ summary }: { summary: HomeSummary }) {
  const cells = [
    { label: 'Mine', value: summary.mine, href: '/issues', icon: User },
    { label: 'Open', value: summary.open, href: '/issues', icon: AlertCircle },
    {
      label: 'Live',
      value: summary.activeRuns,
      href: '/delivery',
      icon: Activity,
    },
    { label: 'Due soon', value: summary.dueSoon, href: '/issues', icon: Clock },
  ]
  return (
    <section className="divide-border/70 border-border/70 order-3 grid grid-cols-4 divide-x border-y py-3 lg:order-1 lg:col-span-12">
      {cells.map(({ label, value, href, icon: Icon }) => (
        <Link
          key={label}
          href={href}
          className="flex min-w-0 items-center justify-center gap-2 px-1 py-1 first:pl-0 last:pr-0 sm:gap-3"
        >
          <Icon
            aria-hidden="true"
            className="text-muted-foreground hidden size-4 shrink-0 sm:block"
          />
          <span className="min-w-0 text-center sm:text-left">
            <span className="block text-lg leading-none font-semibold tabular-nums sm:text-xl">
              {value}
            </span>
            <span className="text-muted-foreground mt-1 block truncate text-[0.6875rem] sm:text-xs">
              {label}
            </span>
          </span>
        </Link>
      ))}
    </section>
  )
}

function MyWork({ issues }: { issues: HomeDashboardIssueSummary[] }) {
  const rows = [...issues].sort(issueOrder).slice(0, ISSUE_LIMIT)
  return (
    <section className={sectionClass('order-4 lg:col-span-5')}>
      <SectionHeading title="My work" href="/issues" />
      {rows.length ? (
        <ul className="divide-border/60 divide-y">
          {rows.map((issue) => (
            <li key={issue.id}>
              <Link
                href={`/issues/${issue.identifier}`}
                className="flex min-h-14 min-w-0 items-center gap-3 py-2"
              >
                <span
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    issue.blocked
                      ? 'bg-amber-500'
                      : issue.startedAt
                        ? 'bg-sky-500'
                        : 'bg-muted-foreground/50'
                  )}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {issue.title}
                  </span>
                  <span className="text-muted-foreground mt-0.5 block truncate text-xs">
                    {issue.identifier} · {issue.status}
                    {issue.dueDate
                      ? ` · Due ${new Date(issue.dueDate * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
                      : ''}
                  </span>
                </span>
                {issue.priority === 'urgent' || issue.priority === 'high' ? (
                  <span className="shrink-0 text-[0.6875rem] font-semibold text-rose-700 dark:text-rose-300">
                    {issue.priority}
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground py-1 text-sm">
          Nothing assigned to you.
        </p>
      )}
    </section>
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
    <section className={sectionClass('order-5 lg:col-span-7')}>
      <SectionHeading title="Projects" href="/projects" />
      {rows.length ? (
        <ul className="divide-border/60 divide-y">
          {rows.map((project) => {
            const activity = counts.get(project.id)
            return (
              <li key={project.id}>
                <Link
                  href={`/projects/${project.id}`}
                  className="flex min-h-14 min-w-0 items-center gap-3 py-2"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-xs font-bold text-sky-700 dark:text-sky-300">
                    {project.key.slice(0, 3)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {project.name}
                    </span>
                    <span className="text-muted-foreground mt-0.5 flex min-w-0 flex-wrap gap-x-2 text-xs">
                      <span>{project.key}</span>
                      <span>·</span>
                      <span>{project.status}</span>
                    </span>
                    {activity?.runs.size ? (
                      <span className="text-muted-foreground mt-1 block max-w-full truncate text-xs tabular-nums">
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
        <p className="text-muted-foreground py-1 text-sm">
          No active projects.
        </p>
      )}
    </section>
  )
}

function RecentOutcomes({
  outcomes,
}: {
  outcomes: AgentExecutionReportSummary[]
}) {
  return (
    <section className={sectionClass('order-6 lg:col-span-12')}>
      <SectionHeading title="Recently completed" href="/reports/delivery" />
      {outcomes.length ? (
        <ul className="divide-border/60 grid min-w-0 gap-x-8 divide-y lg:grid-cols-2 lg:divide-y-0">
          {outcomes.slice(0, OUTCOME_LIMIT).map((report) => (
            <li
              key={report.id}
              className="border-border/60 min-w-0 py-2.5 first:pt-0 lg:border-b lg:last:border-b-0"
            >
              <Link
                href={`/reports/delivery/${report.id}`}
                className="flex min-h-11 min-w-0 items-start gap-2"
              >
                {report.outcome === 'failed' ? (
                  <XCircle
                    className="mt-0.5 size-4 shrink-0 text-rose-600"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle
                    className="mt-0.5 size-4 shrink-0 text-emerald-600"
                    aria-hidden="true"
                  />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {report.projectKey} · {report.issueIdentifier} · Run #
                    {report.runNumber}
                  </span>
                  <span className="text-muted-foreground mt-0.5 line-clamp-2 block text-xs break-words">
                    {report.summary || report.title}
                    {report.outcome ? ` · ${report.outcome}` : ''}
                  </span>
                </span>
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {new Date(report.submittedAt * 1000).toLocaleTimeString(
                    undefined,
                    { hour: 'numeric', minute: '2-digit' }
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground py-1 text-sm">
          Completed Runs and reports will appear here.
        </p>
      )}
    </section>
  )
}

export function HomeDashboard({
  canViewDelivery,
  initialActive,
  initialNow,
  summary,
  issues,
  projects,
  outcomes,
}: HomeDashboardProps) {
  const [activeResult, setActiveResult] = useState(initialActive)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [now, setNow] = useState(initialNow)
  const interval = activeResult.data?.data.length
    ? HOME_POLL_ACTIVE_MS
    : HOME_POLL_IDLE_MS

  useEffect(() => {
    let disposed = false
    let pending = false
    let controller: AbortController | undefined

    async function refresh() {
      if (document.hidden || pending || !canViewDelivery) return
      pending = true
      controller = new AbortController()
      try {
        const next = await deliveryClient.active(100, controller.signal, false)
        if (disposed) return
        if (next.error) setRefreshFailed(true)
        else {
          setActiveResult({ data: next.data, error: null })
          setRefreshFailed(false)
          setNow(Math.floor(Date.now() / 1000))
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
  }, [canViewDelivery, interval])

  useEffect(() => {
    const timer = window.setInterval(
      () => setNow(Math.floor(Date.now() / 1000)),
      1_000
    )
    return () => window.clearInterval(timer)
  }, [])

  const active = activeResult.data?.data ?? EMPTY_ACTIVE_WORK
  const live = active.filter(
    (item) => resolveHomePresence(item, now) === 'live'
  )
  const workingRuns = new Set(
    live.flatMap((item) => (item.run ? [item.run.id] : []))
  ).size
  const runningAgents = new Set(
    live.flatMap((item) => [
      ...(item.orchestrator?.presence?.state === 'live'
        ? [item.orchestrator.id]
        : []),
      ...item.activeExecutions
        .filter(
          (execution) =>
            execution.status === 'running' &&
            execution.presence?.state === 'live' &&
            execution.presence.expiresAt !== null &&
            execution.presence.expiresAt >= now
        )
        .map((execution) => execution.id),
    ])
  ).size
  const effectiveSummary = {
    ...summary,
    activeRuns: workingRuns,
    activeExecutions: runningAgents,
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-y-5 lg:grid-cols-12 lg:gap-x-8 lg:gap-y-7">
      <SummaryStrip summary={effectiveSummary} />
      <LiveNow
        result={activeResult}
        canViewDelivery={canViewDelivery}
        now={now}
        refreshFailed={refreshFailed}
      />
      <MyWork issues={issues} />
      <ActiveProjects projects={projects} active={live} />
      <RecentOutcomes outcomes={outcomes} />
    </div>
  )
}

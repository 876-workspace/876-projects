'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import type { Result } from '@876/projects'
import type {
  ActiveDeliveryWork,
  ActiveDeliveryWorkList,
  AgentExecutionReportSummary,
  HomeDashboardAttentionItem,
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

import { deliveryClient } from '@/lib/client/delivery'
import {
  activeAgentCount,
  friendlyAgentName,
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
  live: 'Live',
  recent: 'Recent',
  queued: 'Queued',
  blocked: 'Blocked',
  verifying: 'Verifying',
  waiting: 'Waiting',
  stale: 'Stale',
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
  queued: {
    dot: 'bg-sky-500',
    badge: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  blocked: {
    dot: 'bg-amber-500',
    badge: 'bg-amber-500/10 text-amber-800 dark:text-amber-300',
  },
  verifying: {
    dot: 'bg-violet-500',
    badge: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  },
  waiting: {
    dot: 'bg-muted-foreground/60',
    badge: 'bg-muted text-muted-foreground',
  },
  stale: {
    dot: 'bg-amber-600',
    badge: 'bg-amber-500/10 text-amber-800 dark:text-amber-300',
  },
}

type HomeSummary = {
  mine: number
  open: number
  activeRuns: number
  activeExecutions: number
  blockedRuns: number
  verifyingRuns: number
  dueSoon: number
}

export type HomeDashboardProps = {
  canViewDelivery: boolean
  initialActive: Result<ActiveDeliveryWorkList>
  initialNow: number
  summary: HomeSummary
  issues: HomeDashboardIssueSummary[]
  projects: HomeDashboardProjectSummary[]
  attention: HomeDashboardAttentionItem[]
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
  return cn('min-w-0 border-t border-border/70 pt-5 lg:border-0 lg:pt-0', className)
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
          <span className="text-muted-foreground truncate text-xs">{detail}</span>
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
  const name = friendlyAgentName(
    execution.modelKey,
    execution.rawModelIdentifier,
    execution.harnessKey,
    execution.role
  )
  const role = execution.role[0].toUpperCase() + execution.role.slice(1)
  const harness = execution.harnessKey
    ? execution.harnessKey
        .split(/[-_]/)
        .map((part) => `${part[0].toUpperCase()}${part.slice(1)}`)
        .join(' ')
    : null
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden="true"
        className={cn(
          'size-2 shrink-0 rounded-full',
          execution.status === 'running' ? 'bg-emerald-500' : 'bg-sky-500'
        )}
      />
      <span className="min-w-0 truncate text-sm font-medium">{name}</span>
      <span className="text-muted-foreground truncate text-xs">
        {primary ? 'Orchestrator' : role}
        {harness ? ` · ${harness}` : ''}
      </span>
      <ActivityAge at={execution.lastActivityAt} now={now} />
    </div>
  )
}

function LiveWorkRow({
  item,
  now,
}: {
  item: ActiveDeliveryWork
  now: number
}) {
  const presence = resolveHomePresence(item, now)
  const agents = subAgents(item)
  const leadAgent =
    item.orchestrator ??
    item.activeExecutions.find((execution) => execution.status === 'running')
  const currentStep = item.currentStep?.title
  const lastActivity = Math.max(
    item.latestActivity.at,
    item.harnessSession?.lastSeenAt ?? 0,
    ...item.activeExecutions.map((execution) => execution.lastActivityAt),
    item.orchestrator?.lastActivityAt ?? 0
  )
  return (
    <li className="border-b border-border/60 last:border-b-0">
      <details className="group">
        <summary className="flex min-h-16 cursor-pointer list-none items-start gap-3 py-3 [&::-webkit-details-marker]:hidden">
          <span
            aria-label={PRESENCE_LABEL[presence]}
            className={cn('mt-1.5 size-2.5 shrink-0 rounded-full', PRESENCE_STYLE[presence].dot)}
          />
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-xs font-semibold text-sky-700 dark:text-sky-300">
                {item.project.key}
              </span>
              <span className="text-muted-foreground text-xs">·</span>
              <span className="text-xs font-semibold">{item.issue.identifier}</span>
              <span className={cn('rounded-full px-2 py-0.5 text-[0.6875rem] font-semibold', PRESENCE_STYLE[presence].badge)}>
                {PRESENCE_LABEL[presence]}
              </span>
              <ActivityAge at={lastActivity} now={now} />
            </span>
            <span className="mt-1 block line-clamp-2 break-words text-sm font-medium leading-5">
              {item.issue.title}
            </span>
            <span className="text-muted-foreground mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span>
                {item.run ? `Run #${item.run.number} · ${item.run.status}` : 'Started Issue'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="min-w-0 break-words">
                {currentStep ?? 'No current Step'}
              </span>
            </span>
            <span className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              {leadAgent ? (
                <span className="truncate font-medium">
                  {friendlyAgentName(
                    leadAgent.modelKey,
                    leadAgent.rawModelIdentifier,
                    leadAgent.harnessKey,
                    leadAgent.role
                  )}
                </span>
              ) : null}
              {activeAgentCount(item) > 0 ? (
                <span className="text-muted-foreground inline-flex items-center gap-1">
                  <Users className="size-3.5" aria-hidden="true" />
                  {activeAgentCount(item)} active
                  {agents.length ? ` · ${agents.length} executions` : ''}
                </span>
              ) : (
                <span className="text-muted-foreground">No active agent</span>
              )}
            </span>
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
            <Link
              href={`/projects/${item.project.id}`}
              className="inline-flex min-h-11 items-center text-sm font-medium text-sky-700 underline-offset-4 hover:underline dark:text-sky-300"
            >
              View Project <ArrowRight className="ml-1 size-3.5" />
            </Link>
          </div>
          {item.orchestrator ? (
            <div>
              <p className="text-muted-foreground mb-1 text-[0.6875rem] font-semibold tracking-wide uppercase">
                Orchestrator
              </p>
              <AgentIdentity execution={item.orchestrator} now={now} primary />
            </div>
          ) : null}
          {agents.length ? (
            <div>
              <p className="text-muted-foreground mb-1 text-[0.6875rem] font-semibold tracking-wide uppercase">
                Agents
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
                    className="inline-flex min-h-11 max-w-full items-center break-all text-xs font-medium text-sky-700 underline-offset-4 hover:underline dark:text-sky-300"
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
  const sorted = useMemo(() => sortHomeActiveWork(items, now), [items, now])
  const runCount = new Set(items.flatMap((item) => (item.run ? [item.run.id] : []))).size
  const agentCount = items.reduce((count, item) => count + activeAgentCount(item), 0)
  const interval = items.length > 0 ? HOME_POLL_ACTIVE_MS : HOME_POLL_IDLE_MS

  return (
    <section id="live-now" className={sectionClass('order-1 lg:col-span-8 lg:row-span-2')}>
      <SectionHeading
        title="Live now"
        detail={canViewDelivery ? `${runCount}${result.data?.has_more ? '+' : ''} ${runCount === 1 ? 'run' : 'runs'} · ${agentCount} ${agentCount === 1 ? 'agent' : 'agents'}` : undefined}
      />
      {result.error ? (
        <AppError title="Live work could not be loaded" error={result.error} variant="banner" />
      ) : null}
      {refreshFailed && items.length ? (
        <p role="status" className="text-muted-foreground mb-2 text-xs">
          Could not refresh. Showing the latest available activity.
        </p>
      ) : null}
      {!canViewDelivery ? (
        <p className="text-muted-foreground text-sm">Live delivery activity is not available for this workspace.</p>
      ) : sorted.length === 0 && !result.error ? (
        <p className="text-muted-foreground py-2 text-sm">No agents active right now. Active implementation work will appear here.</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {sorted.map((item) => (
            <LiveWorkRow key={item.run?.id ?? item.issue.id} item={item} now={now} />
          ))}
        </ul>
      )}
      <span className="sr-only" aria-live="polite">
        {sorted.length ? `Updating live work every ${interval / 1000} seconds.` : ''}
      </span>
    </section>
  )
}

function AttentionList({
  active,
  attention,
  outcomes,
  issues,
  now,
}: {
  active: ActiveDeliveryWork[]
  attention: HomeDashboardAttentionItem[]
  outcomes: AgentExecutionReportSummary[]
  issues: HomeDashboardIssueSummary[]
  now: number
}) {
  const items = [
    ...attention.map((item) => ({
      key: item.id,
      href: item.runId
        ? `/delivery/runs/${item.runId}`
        : `/issues/${item.issueIdentifier}`,
      issue: item.issueIdentifier,
      title: item.issueTitle,
      reason: item.summary || item.title,
      tone: (item.kind === 'verification-failure' || item.kind === 'failed-report'
        ? 'failed'
        : 'blocked') as 'failed' | 'blocked',
    })),
    ...active.flatMap((item) => {
      const presence = resolveHomePresence(item, now)
      const verificationFailed = item.verification.failed > 0
      if (presence !== 'blocked' && presence !== 'stale' && !verificationFailed)
        return []
      return [
        {
          key: verificationFailed
            ? `${item.run?.id ?? item.issue.id}:verification`
            : item.run?.id ?? item.issue.id,
          href: item.run
            ? `/delivery/runs/${item.run.id}`
            : `/issues/${item.issue.identifier}`,
          issue: item.issue.identifier,
          title: item.issue.title,
          reason: verificationFailed
            ? `${item.verification.failed} failed ${item.verification.failed === 1 ? 'check' : 'checks'}`
            : presence === 'blocked'
              ? `${item.taskCounts.blocked || 1} blocked ${item.taskCounts.blocked === 1 ? 'task' : 'tasks'}`
              : 'No recent execution or session activity',
          tone: verificationFailed ? 'failed' as const : presence,
        },
      ]
    }),
    ...outcomes
      .filter(
        (report) =>
          report.status === 'final' &&
          report.outcome === 'failed' &&
          !attention.some((item) => item.id === report.id)
      )
      .map((report) => ({
        key: report.id,
        href: `/reports/delivery/${report.id}`,
        issue: report.issueIdentifier,
        title: report.title,
        reason: 'Execution report failed',
        tone: 'failed' as const,
      })),
    ...issues
      .filter((issue) => issue.dueDate !== null && issue.dueDate < now)
      .slice(0, 2)
      .map((issue) => ({
        key: issue.id,
        href: `/issues/${issue.identifier}`,
        issue: issue.identifier,
        title: issue.title,
        reason: 'Overdue Issue',
        tone: 'blocked' as const,
      })),
  ].filter((item, index, all) => all.findIndex((candidate) => candidate.key === item.key) === index).slice(0, 5)

  if (!items.length) return null
  return (
    <section className={sectionClass('order-2 lg:col-span-4')}>
      <SectionHeading title="Needs attention" detail={`${items.length}`} />
      <ul className="divide-y divide-border/60">
        {items.map((item) => (
          <li key={item.key} className="py-2.5 first:pt-0 last:pb-0">
            <Link href={item.href} className="group block min-h-11 min-w-0">
              <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                {item.tone === 'failed' ? (
                  <XCircle className="size-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                ) : (
                  <AlertCircle className="size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                )}
                <span className="shrink-0">{item.issue}</span>
                <span className="text-muted-foreground truncate font-normal">{item.reason}</span>
              </span>
              <span className="text-muted-foreground mt-0.5 block truncate pl-6 text-xs group-hover:text-foreground">
                {item.title}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function SummaryStrip({ summary }: { summary: HomeSummary }) {
  const cells = [
    { label: 'Mine', value: summary.mine, href: '/issues', icon: User },
    { label: 'Open', value: summary.open, href: '/issues', icon: AlertCircle },
    { label: 'Active', value: summary.activeRuns, href: '/delivery', icon: Activity },
    { label: 'Due soon', value: summary.dueSoon, href: '/issues', icon: Clock },
  ]
  return (
    <section className="order-3 grid grid-cols-4 divide-x divide-border/70 border-y border-border/70 py-3 lg:order-1 lg:col-span-12">
      {cells.map(({ label, value, href, icon: Icon }) => (
        <Link key={label} href={href} className="flex min-w-0 items-center justify-center gap-2 px-1 py-1 first:pl-0 last:pr-0 sm:gap-3">
          <Icon aria-hidden="true" className="text-muted-foreground hidden size-4 shrink-0 sm:block" />
          <span className="min-w-0 text-center sm:text-left">
            <span className="block text-lg font-semibold leading-none tabular-nums sm:text-xl">{value}</span>
            <span className="text-muted-foreground mt-1 block truncate text-[0.6875rem] sm:text-xs">{label}</span>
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
        <ul className="divide-y divide-border/60">
          {rows.map((issue) => (
            <li key={issue.id}>
              <Link href={`/issues/${issue.identifier}`} className="flex min-h-14 min-w-0 items-center gap-3 py-2">
                <span className={cn('size-2 shrink-0 rounded-full', issue.blocked ? 'bg-amber-500' : issue.startedAt ? 'bg-sky-500' : 'bg-muted-foreground/50')} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{issue.title}</span>
                  <span className="text-muted-foreground mt-0.5 block truncate text-xs">
                    {issue.identifier} · {issue.status}
                    {issue.dueDate ? ` · Due ${new Date(issue.dueDate * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}
                  </span>
                </span>
                {issue.priority === 'urgent' || issue.priority === 'high' ? (
                  <span className="shrink-0 text-[0.6875rem] font-semibold text-rose-700 dark:text-rose-300">{issue.priority}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground py-1 text-sm">Nothing assigned to you.</p>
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
    const entry = counts.get(work.project.id) ?? { runs: new Set(), agents: new Set() }
    if (work.run) entry.runs.add(work.run.id)
    if (work.orchestrator?.status === 'running') entry.agents.add(work.orchestrator.id)
    for (const agent of work.activeExecutions) {
      if (agent.status === 'running') entry.agents.add(agent.id)
    }
    counts.set(work.project.id, entry)
  }
  const rows = projects
    .filter((project) => project.status !== 'completed' && project.status !== 'canceled')
    .sort((a, b) => {
      const byRuns = (counts.get(b.id)?.runs.size ?? 0) - (counts.get(a.id)?.runs.size ?? 0)
      return byRuns || b.updatedAt - a.updatedAt
    })
    .slice(0, PROJECT_LIMIT)

  return (
    <section className={sectionClass('order-5 lg:col-span-7')}>
      <SectionHeading title="Projects" href="/projects" />
      {rows.length ? (
        <ul className="divide-y divide-border/60">
          {rows.map((project) => {
            const activity = counts.get(project.id)
            return (
              <li key={project.id}>
                <Link href={`/projects/${project.id}`} className="flex min-h-14 min-w-0 items-center gap-3 py-2">
                  <span className="bg-sky-500/10 text-sky-700 dark:text-sky-300 flex size-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold">
                    {project.key.slice(0, 3)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{project.name}</span>
                    <span className="text-muted-foreground mt-0.5 flex min-w-0 flex-wrap gap-x-2 text-xs">
                      <span>{project.key}</span>
                      <span>·</span>
                      <span>{project.status}</span>
                    </span>
                    {activity?.runs.size ? (
                      <span className="text-muted-foreground mt-1 block max-w-full truncate text-xs tabular-nums">
                        {activity.runs.size} {activity.runs.size === 1 ? 'run' : 'runs'} · {activity.agents.size} agents
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground py-1 text-sm">No active projects.</p>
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
        <ul className="grid min-w-0 gap-x-8 divide-y divide-border/60 lg:grid-cols-2 lg:divide-y-0">
          {outcomes.slice(0, OUTCOME_LIMIT).map((report) => (
            <li key={report.id} className="min-w-0 border-border/60 py-2.5 first:pt-0 lg:border-b lg:last:border-b-0">
              <Link href={`/reports/delivery/${report.id}`} className="flex min-h-11 min-w-0 items-start gap-2">
                {report.outcome === 'failed' ? (
                  <XCircle className="mt-0.5 size-4 shrink-0 text-rose-600" aria-hidden="true" />
                ) : (
                  <CheckCircle className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {report.projectKey} · {report.issueIdentifier} · Run #{report.runNumber}
                  </span>
                  <span className="text-muted-foreground mt-0.5 block line-clamp-2 break-words text-xs">
                    {report.summary || report.title}
                    {report.outcome ? ` · ${report.outcome}` : ''}
                  </span>
                </span>
                <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                  {new Date(report.submittedAt * 1000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground py-1 text-sm">Completed Runs and reports will appear here.</p>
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
  attention,
  outcomes,
}: HomeDashboardProps) {
  const [activeResult, setActiveResult] = useState(initialActive)
  const [refreshFailed, setRefreshFailed] = useState(false)
  const [now, setNow] = useState(initialNow)
  const active = activeResult.data?.data ?? []
  const interval = active.length ? HOME_POLL_ACTIVE_MS : HOME_POLL_IDLE_MS

  useEffect(() => {
    let disposed = false
    let pending = false
    let controller: AbortController | undefined

    async function refresh() {
      if (document.hidden || pending || !canViewDelivery) return
      pending = true
      controller = new AbortController()
      try {
        const next = await deliveryClient.active(25, controller.signal)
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

  const workingRuns = new Set(active.flatMap((item) => (item.run ? [item.run.id] : []))).size
  const runningAgents = new Set(
    active.flatMap((item) => [
      ...(item.orchestrator?.status === 'running' ? [item.orchestrator.id] : []),
      ...item.activeExecutions
        .filter((execution) => execution.status === 'running')
        .map((execution) => execution.id),
    ])
  ).size
  const effectiveSummary = {
    ...summary,
    activeRuns: workingRuns,
    activeExecutions: runningAgents,
    blockedRuns: active.filter((item) => item.blocked || item.taskCounts.blocked > 0).length,
    verifyingRuns: active.filter((item) => item.run?.status === 'verifying').length,
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-y-5 lg:grid-cols-12 lg:gap-x-8 lg:gap-y-7">
      <SummaryStrip summary={effectiveSummary} />
      <LiveNow result={activeResult} canViewDelivery={canViewDelivery} now={now} refreshFailed={refreshFailed} />
      <AttentionList active={active} attention={attention} outcomes={outcomes} issues={issues} now={now} />
      <MyWork issues={issues} />
      <ActiveProjects projects={projects} active={active} />
      <RecentOutcomes outcomes={outcomes} />
      <span className="sr-only">
        {summary.activeExecutions} active executions, {summary.blockedRuns} blocked runs, {summary.verifyingRuns} verifying runs.
      </span>
    </div>
  )
}

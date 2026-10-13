'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { Result } from '@876/projects'
import type {
  ActiveDeliveryWork,
  ActiveDeliveryScope,
  ActiveDeliveryWorkList,
  ActiveExecutionSummary,
  ExecutionReportSummary,
  HomeDashboardIssueSummary,
  HomeDashboardProjectSummary,
} from '@876/projects/contracts'
import {
  ArrowRight,
  CheckCircle,
  ChevronDown,
  Users,
  XCircle,
} from '@876/ui/icons'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { cn } from '@876/core/utils'
import { AiMark } from '@/features/delivery/components/ai-mark'
import { resolveExecutionAttribution } from '@/features/delivery/lib/execution-attribution'

import { deliveryClient } from '@/lib/client/delivery'
import { LiveDeliverySection } from '@/features/live/components/live-delivery-section'
import { useLiveDelivery } from '@/features/live/hooks/use-live-delivery'
import { homeLiveScopes } from '@/features/live/visible-scopes'
import {
  activeAgentCount,
  executionTopologyLabel,
  liveHomeWork,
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
const REPORTS_LIMIT = 6
const EMPTY_ACTIVE_WORK: ActiveDeliveryWork[] = []

const PRESENCE_LABEL: Record<HomePresence, string> = {
  live: 'Live',
  recent: 'Recent',
  idle: 'Idle',
  stale: 'Stale',
  offline: 'Offline',
}

const PRESENCE_DOT: Record<HomePresence, string> = {
  live: 'bg-good motion-safe:animate-pulse motion-reduce:animate-none',
  recent: 'bg-info',
  idle: 'bg-fg-subtle',
  stale: 'bg-warn',
  offline: 'bg-fg-subtle',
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
        <h2 className="text-fg text-[15px] leading-6 font-medium tracking-[-0.01em]">
          {title}
        </h2>
        {detail ? (
          <span className="text-fg-muted truncate text-[11px]">{detail}</span>
        ) : null}
      </div>
      {href ? (
        <Link
          href={href}
          className="text-fg-muted hover:text-fg shrink-0 text-[11.5px] font-medium"
        >
          See all
        </Link>
      ) : null}
    </div>
  )
}

function ActivityAge({ at, now }: { at: number; now: number }) {
  return (
    <span
      data-testid="agent-activity-age"
      suppressHydrationWarning
      className="text-fg-muted shrink-0 text-[11px] whitespace-nowrap tabular-nums"
    >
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
        className="bg-fg/[0.08] h-1.5 min-w-12 flex-1 overflow-hidden rounded-full"
        role="progressbar"
        aria-label={`${completed} of ${total} tasks complete`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={completed}
      >
        <div
          className="bg-good h-full rounded-full transition-[width]"
          style={{ width: `${percentage}%` }}
        />
      </div>
      <span className="text-fg-muted shrink-0 text-[11px] tabular-nums">
        {completed}/{total}
        {inProgress ? ` · ${inProgress} active` : ''}
        {blocked ? ` · ${blocked} blocked` : ''}
      </span>
    </div>
  )
}

/**
 * Runtime-first reasoning label for Home identity rows. Mirrors the Live
 * view resolution order (runtime option → canonical → effective → raw →
 * normalized) and returns null when nothing reliable was reported, so the
 * collapsed row omits the segment instead of inventing a level.
 */
function resolveIdentityReasoning(execution: {
  runtimeConfiguration: ActiveExecutionSummary['runtimeConfiguration']
  rawReasoningEffort?: ActiveExecutionSummary['rawReasoningEffort']
  reasoningEffort?: ActiveExecutionSummary['reasoningEffort']
}): string | null {
  const reasoning = execution.runtimeConfiguration?.options.find(
    (option) => option.semanticKey === 'reasoning.effort'
  )
  const effort =
    reasoning?.canonicalValue ??
    reasoning?.effectiveValue ??
    execution.rawReasoningEffort ??
    execution.reasoningEffort
  if (effort == null || String(effort).trim() === '') return null
  const label = String(effort)
  return `${label[0]?.toLocaleUpperCase()}${label.slice(1)}`
}

export function AgentIdentity({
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
  const reasoning = resolveIdentityReasoning(execution)
  const roleLabel = primary
    ? 'Orchestrator'
    : attribution.role.replace(/-/g, ' ')
  const live =
    execution.status === 'running' &&
    execution.presence?.state === 'live' &&
    execution.presence.expiresAt !== null &&
    execution.presence.expiresAt >= now
  const stateLabel =
    execution.status === 'queued' ? 'Queued' : live ? 'Live' : 'Last active'
  const dot = (
    <span
      aria-hidden="true"
      className={cn(
        'size-1.5 shrink-0 rounded-full',
        live
          ? 'bg-good'
          : execution.status === 'queued'
            ? 'bg-info'
            : 'bg-fg-subtle'
      )}
    />
  )
  return (
    <div
      data-testid="agent-identity"
      role="group"
      aria-label={`${model.name}, running via ${harness.name}${reasoning ? `, ${reasoning} reasoning` : ''}, ${roleLabel}, ${stateLabel}`}
      className="min-w-0"
    >
      <div
        data-testid="agent-identity-desktop"
        className="hidden min-w-0 items-center gap-2 sm:flex"
      >
        {dot}
        <AiMark iconKey={model.iconKey} name={model.name} className="size-4" />
        <span
          className="text-fg min-w-0 truncate text-xs font-medium"
          title={model.name}
        >
          {model.name}
        </span>
        <span className="text-fg-muted min-w-0 truncate text-[11px]">
          {reasoning ? `${reasoning} · ` : ''}
          {harness.name} · {roleLabel} · {stateLabel}
        </span>
        <ActivityAge at={execution.lastActivityAt} now={now} />
      </div>
      <div
        data-testid="agent-identity-mobile"
        className="flex min-w-0 flex-col gap-0.5 sm:hidden"
      >
        <div className="flex min-w-0 items-center gap-2">
          {dot}
          <AiMark
            iconKey={model.iconKey}
            name={model.name}
            className="size-4 shrink-0"
          />
          <span
            data-testid="agent-model-name"
            title={model.name}
            className="text-fg line-clamp-2 min-w-0 flex-1 text-xs font-medium break-words"
          >
            {model.name}
          </span>
          <ActivityAge at={execution.lastActivityAt} now={now} />
        </div>
        <div className="text-fg-muted flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px]">
          <AiMark
            iconKey={harness.iconKey}
            name={harness.name}
            className="size-3.5 shrink-0"
          />
          <span data-testid="agent-harness" className="shrink-0">
            {harness.name}
          </span>
          {reasoning ? (
            <>
              <span aria-hidden="true">·</span>
              <span data-testid="agent-reasoning" className="shrink-0">
                {reasoning}
              </span>
            </>
          ) : null}
          <span aria-hidden="true">·</span>
          <span data-testid="agent-role" className="shrink-0">
            {roleLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span className="min-w-0 truncate">{stateLabel}</span>
        </div>
      </div>
    </div>
  )
}

export function LiveWorkRow({
  item,
  now,
}: {
  item: ActiveDeliveryWork
  now: number
}) {
  const presence = resolveHomePresence(item, now)
  const agents = subAgents(item)
  const pattern = item.run?.executionPattern
  const agentCount = activeAgentCount(item, now)
  const agentUnit = pattern === 'parallel' ? 'worker' : 'agent'
  const agentNoun = agentCount === 1 ? agentUnit : `${agentUnit}s`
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
    <li className="border-line border-b last:border-b-0">
      <details className="group">
        <summary className="flex min-h-16 cursor-pointer list-none items-start gap-3 py-3 [&::-webkit-details-marker]:hidden">
          <span
            aria-label={PRESENCE_LABEL[presence]}
            role="img"
            className={cn(
              'mt-1.5 size-2 shrink-0 rounded-full',
              PRESENCE_DOT[presence]
            )}
          />
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-fg-muted text-[11px] font-semibold">
                {item.project.key}
              </span>
              {item.milestone ? (
                <>
                  <span
                    aria-hidden="true"
                    className="text-fg-subtle text-[11px]"
                  >
                    ·
                  </span>
                  <Link
                    href={`/milestones/${item.milestone.id}`}
                    className="text-fg min-w-0 truncate text-[11px] font-medium hover:underline"
                    title={item.milestone.name}
                  >
                    {item.milestone.name}
                  </Link>
                </>
              ) : (
                <>
                  <span
                    aria-hidden="true"
                    className="text-fg-subtle text-[11px]"
                  >
                    ·
                  </span>
                  <span className="text-fg-muted text-[11px]">
                    No Milestone
                  </span>
                </>
              )}
              <span aria-hidden="true" className="text-fg-subtle text-[11px]">
                ·
              </span>
              {item.cycle ? (
                <Link
                  href={`/cycles/${item.cycle.id}`}
                  className="text-fg min-w-0 truncate text-[11px] hover:underline"
                  title={item.cycle.name}
                >
                  {item.cycle.name}
                </Link>
              ) : (
                <span className="text-fg-muted min-w-0 truncate text-[11px]">
                  No cycle assigned
                </span>
              )}
              <span aria-hidden="true" className="text-fg-subtle text-[11px]">
                ·
              </span>
              <span className="text-fg text-[11px] font-semibold">
                {item.issue.identifier}
              </span>
              <span className="text-fg-muted text-[11px]">
                {PRESENCE_LABEL[presence]}
              </span>
              <ActivityAge at={lastActivity} now={now} />
            </span>
            <span className="text-fg mt-1 line-clamp-2 block text-[13px] leading-5 font-medium break-words">
              {item.issue.title}
            </span>
            <span className="text-fg-muted mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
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
            <span className="mt-1 flex min-w-0 flex-col gap-1 text-xs sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2 sm:gap-y-1">
              {leadAgent ? (
                <AgentIdentity
                  execution={leadAgent}
                  now={now}
                  primary={leadAgent.id === item.orchestrator?.id}
                />
              ) : null}
              {agentCount > 0 ? (
                <span
                  data-testid="agent-count"
                  className="text-fg-muted inline-flex items-center gap-1 text-[11px]"
                >
                  <Users className="size-3" aria-hidden="true" />
                  {agentCount} {agentNoun} executing
                </span>
              ) : null}
            </span>
            {pattern !== 'direct' && agents.length ? (
              <span
                aria-label="Subagents running"
                className="text-fg-muted mt-1 flex min-w-0 flex-col gap-y-0.5 text-[11px] sm:flex-row sm:flex-wrap sm:gap-x-3 sm:gap-y-1"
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
                  const subReasoning = resolveIdentityReasoning(agent)
                  return (
                    <span key={agent.id} className="min-w-0 sm:truncate">
                      {attribution.model.name} · {attribution.harness.name}
                      {subReasoning ? ` · ${subReasoning}` : ''} · {state}
                    </span>
                  )
                })}
              </span>
            ) : null}
            <ProgressMini item={item} />
          </span>
          <ChevronDown
            aria-hidden="true"
            className="text-fg-muted mt-1 size-4 shrink-0 transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="ml-5 space-y-3 pb-4 pl-3">
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Link
              href={`/issues/${item.issue.identifier}`}
              className="text-fg inline-flex min-h-8 items-center text-[12.5px] font-medium underline-offset-4 hover:underline"
            >
              View Issue <ArrowRight className="ml-1 size-3.5" />
            </Link>
            {item.run ? (
              <Link
                href={`/delivery/runs/${item.run.id}`}
                className="text-fg inline-flex min-h-8 items-center text-[12.5px] font-medium underline-offset-4 hover:underline"
              >
                View Run <ArrowRight className="ml-1 size-3.5" />
              </Link>
            ) : null}
            {item.milestone ? (
              <Link
                href={`/milestones/${item.milestone.id}`}
                className="text-fg inline-flex min-h-8 items-center text-[12.5px] font-medium underline-offset-4 hover:underline"
              >
                View Milestone <ArrowRight className="ml-1 size-3.5" />
              </Link>
            ) : null}
            <Link
              href={`/projects/${item.project.id}`}
              className="text-fg inline-flex min-h-8 items-center text-[12.5px] font-medium underline-offset-4 hover:underline"
            >
              View Project <ArrowRight className="ml-1 size-3.5" />
            </Link>
          </div>
          {pattern === 'orchestrated' && item.orchestrator ? (
            <div>
              <p className="text-fg-muted mb-1 text-[11px] font-medium">
                Orchestrator
              </p>
              <AgentIdentity execution={item.orchestrator} now={now} primary />
            </div>
          ) : null}
          {pattern === 'direct' && leadAgent ? (
            <div>
              <p className="text-fg-muted mb-1 text-[11px] font-medium">
                Agent
              </p>
              <AgentIdentity execution={leadAgent} now={now} />
            </div>
          ) : null}
          {pattern !== 'direct' && agents.length ? (
            <div>
              <p className="text-fg-muted mb-1 text-[11px] font-medium">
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
            <div className="grid min-w-0 gap-2 text-[11px] sm:grid-cols-2">
              {item.run?.baseRevision ? (
                <p className="text-fg min-w-0 break-all">
                  <span className="text-fg-muted">Base: </span>
                  {item.run.baseRevision}
                </p>
              ) : null}
              {item.branch ? (
                <p className="text-fg min-w-0 break-all">
                  <span className="text-fg-muted">Branch: </span>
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
                    className="text-fg inline-flex min-h-8 max-w-full items-center text-[11.5px] font-medium break-all underline-offset-4 hover:underline"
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
    <section id="live-now" className="min-w-0 lg:col-span-7">
      <ProjectsCard>
        <SectionHeading
          title="Live & active work"
          href={canViewDelivery ? '/delivery' : undefined}
          detail={
            canViewDelivery
              ? `${agentCount} live ${agentCount === 1 ? 'agent' : 'agents'} · ${activeRunCount}${liveItems.length > 0 && result.data?.has_more ? '+' : ''} active ${activeRunCount === 1 ? 'Run' : 'Runs'}`
              : undefined
          }
        />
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
          <p className="text-fg-muted py-2 text-[12.5px]">
            No active Runs or agents right now.
          </p>
        ) : (
          <ul className="divide-line divide-y">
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
    </section>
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
    <section className="min-w-0 lg:col-span-5">
      <ProjectsCard>
        <SectionHeading title="My work" href="/issues" />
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
    <section className="min-w-0 lg:col-span-7">
      <ProjectsCard>
        <SectionHeading title="Projects" href="/projects" />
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
                    <span className="bg-surface-2 text-fg-muted flex size-9 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold">
                      {project.key.slice(0, 3)}
                    </span>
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
    </section>
  )
}

function RecentReports({ reports }: { reports: ExecutionReportSummary[] }) {
  return (
    <section className="min-w-0 lg:col-span-5">
      <ProjectsCard>
        <SectionHeading title="Recently completed" href="/reports/delivery" />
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
                  <span className="text-fg-muted shrink-0 text-[11px] tabular-nums">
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
          <p className="text-fg-muted py-1 text-[12.5px]">
            Completed Runs and reports will appear here.
          </p>
        )}
      </ProjectsCard>
    </section>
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
  const [now, setNow] = useState(initialNow)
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
  }, [canViewDelivery, interval, initialScopes])

  useEffect(() => {
    const timer = window.setInterval(
      () => setNow(Math.floor(Date.now() / 1000)),
      initialScopes === undefined ? 1_000 : 30_000
    )
    return () => window.clearInterval(timer)
  }, [initialScopes])

  const workingRuns = new Set(
    live.flatMap((item) => (item.run ? [item.run.id] : []))
  ).size
  const runningAgents = live.reduce(
    (count, item) => count + activeAgentCount(item, now),
    0
  )
  const visibleScopes = homeLiveScopes(liveDelivery.scopes)
  const effectiveSummary = {
    ...summary,
    activeRuns:
      initialScopes === undefined
        ? workingRuns
        : visibleScopes.filter((scope) => scope.lifecycle?.state === 'live')
            .length,
    activeExecutions:
      initialScopes === undefined
        ? runningAgents
        : visibleScopes.reduce(
            (count, scope) => count + scope.presence.liveAgentCount,
            0
          ),
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4 pb-[calc(env(safe-area-inset-bottom)+8rem)] lg:grid-cols-12">
      <SummaryStrip summary={effectiveSummary} />
      {initialScopes !== undefined ? (
        canViewDelivery ? (
          <LiveDeliverySection {...liveDelivery} />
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
      <RecentReports reports={reports} />
    </div>
  )
}

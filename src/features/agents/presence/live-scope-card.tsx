'use client'

import Link from 'next/link'
import { useId, useState, type ReactNode } from 'react'
import type { LiveAgentCounts } from '@876/projects/contracts'
import { AlertCircle, ChevronDown } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import {
  formatCompactRelativeTime,
  formatRelativeTime,
} from '@/features/agents/polling/relative-time'
import { SessionFleetLine } from '@/features/agents/fleet/session-fleet-line'
import { SOURCE_LABELS } from '@/features/agents/fleet/runtime-activity-model'
import {
  PROVENANCE_HINTS,
  PROVENANCE_LABELS,
  sessionProvenance,
} from '@/features/fleet/provenance'
import { AgentAvatar, AgentIdentity, CurrentTaskLine } from './agent-row'
import {
  Collapse,
  DetailsLink,
  executionTree,
  foldAgents,
  launchFailureLabel,
  LiveWorkers,
  WorkerTimeline,
} from './execution-list'
import { isIdleUnplannedCard } from './idle-card'
import { LiveTodos } from './live-todos'
import { StageTrack } from './stage-track'
import { MilestoneBadges } from './milestone-badges'
import { PlanMap } from './plan-map'
import { stuckToolLabel } from './row-face'
import { countsSummary } from './row-status'
import { TaskProgress } from './task-blocks'
import type { PresenceCardModel, PresenceExecution } from './types'
import './live-delivery.css'

function Dot({ live }: { live: boolean }) {
  return (
    <span aria-hidden className="relative inline-flex size-2">
      {live ? <span className="live-delivery-ping" /> : null}
      <span
        className={cn(
          'relative size-2 rounded-full',
          live ? 'bg-good' : 'bg-fg-muted'
        )}
      />
    </span>
  )
}

/** Run length at a glance: "45m", "3h 25m", "2d 4h". */
export function formatRunDuration(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ${minutes % 60}m`
  return `${Math.floor(hours / 24)}d ${hours % 24}h`
}

/** Where the lead's data comes from; kept to a tooltip so the card stays short. */
function provenanceHint(lead: PresenceExecution | undefined): string | null {
  if (!lead?.runtime) return null
  const provenance = sessionProvenance(lead.runtime.authority)
  const source = lead.runtimeSummary?.source
  return [
    `${PROVENANCE_LABELS[provenance]}: ${PROVENANCE_HINTS[provenance]}`,
    source && source !== 'none'
      ? `Data source: ${SOURCE_LABELS[source]}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * The card's basic lifecycle status. The stage and tool watchdog can override
 * it while the card is open.
 */
export function cardStatusWord(
  model: Pick<PresenceCardModel, 'terminal' | 'status'>,
  lead: PresenceExecution | undefined
): string {
  if (!model.terminal) return lead?.queued ? 'Queued' : 'Working'
  return model.status === 'Completed' ? 'Done' : 'Stopped'
}

/**
 * Level 1 counts in words. Its `failed` also holds launches that never
 * started, so it is not called "need attention".
 */
function recordedCounts(counts: LiveAgentCounts): string {
  return [
    counts.running ? `${counts.running} running` : null,
    counts.queued ? `${counts.queued} queued` : null,
    counts.finished ? `${counts.finished} done` : null,
    counts.failed ? `${counts.failed} failed` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

const ATTENTION = {
  waiting: { label: 'Waiting on you', tone: 'warn' },
  blocked: { label: 'Blocked', tone: 'bad' },
} as const

/**
 * One Run on Live, kept short: the Goal or work it serves, how long it has
 * run, who leads it, its workers as an avatar strip, and a footer with what
 * it is doing and when it last synced. Stage, milestones, machine, telemetry
 * and tokens sit in the expanded details.
 */
export function LiveScopeCard({
  model,
  now,
  variant = 'standalone',
  onSelect,
  onExpandedChange,
  detailsStatus,
}: {
  model: PresenceCardModel
  now: number
  variant?: 'standalone' | 'embedded'
  onSelect?: (id: string) => void
  /** Set by a caller that reads the details when the card is opened. */
  onExpandedChange?: (expanded: boolean) => void
  /** Loading or failure of that read, shown above the details. */
  detailsStatus?: ReactNode
}) {
  const [expanded, setExpanded] = useState(false)
  // Held here so the line stays open when the card changes its layout.
  const fold = useState(false)
  const id = useId()
  const { executions, terminal, title, agentCounts } = model
  const lead =
    executions.find((execution) => execution.parentId == null) ?? executions[0]
  const children = executions.filter((execution) => execution !== lead)
  // The Run's other orchestrators, each with its own workers. The lead's plan
  // map covers only the lead's, so they are listed under it.
  const peers = executionTree(children)
  const peerIds = new Set(model.peerIds)
  const theirs = new Set<string>()
  for (const { execution } of peers)
    if (
      peerIds.has(execution.id) ||
      (execution.parentId && theirs.has(execution.parentId))
    )
      theirs.add(execution.id)
  const own = children.filter((execution) => !theirs.has(execution.id))
  const others = children.filter((execution) => theirs.has(execution.id))
  // A replaced attempt is part of its task's row, not an agent of its own,
  // when that row is on this card.
  const childIds = new Set(children.map((execution) => execution.id))
  const current = children.filter(
    (execution) =>
      !execution.supersededBy || !childIds.has(execution.supersededBy)
  )
  // Level 1 names no worker or tool: counts and activity are the sign of work.
  const countedWork = Boolean(
    agentCounts &&
    (agentCounts.running + agentCounts.queued > 0 ||
      (lead?.activity && lead.activity.kind !== 'waiting'))
  )
  const idleUnplanned =
    !countedWork && isIdleUnplannedCard(model, lead, children)
  // The same counts as the list below, so the card and its rows agree.
  const grouped = foldAgents(children, now)
  // Failed launches are named once on the card, not as an agent each.
  const { failures } = grouped
  const failedCount = failures.reduce((sum, [, rows]) => sum + rows.length, 0)
  const rollup = [
    agentCounts ? recordedCounts(agentCounts) : countsSummary(grouped.counts),
    failedCount
      ? launchFailureLabel(
          failedCount,
          failures.length === 1 ? failures[0]![0] : null
        )
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const isLive =
    !idleUnplanned &&
    !terminal &&
    (executions.some((execution) => execution.live) ||
      (agentCounts?.running ?? 0) > 0)
  const { shape } = model
  const working =
    agentCounts?.running ??
    grouped.live.filter((execution) => !peerIds.has(execution.id)).length
  const orchestrated =
    shape !== 'solo' && (children.length > 0 || (agentCounts?.total ?? 0) > 0)
  const showPlanMap = orchestrated && model.todos.length > 0
  const stuckTool = !terminal && lead ? stuckToolLabel(lead, now) : null
  const stageAttention =
    model.stage === 'waiting' || model.stage === 'blocked'
      ? ATTENTION[model.stage]
      : null
  const attention = stuckTool
    ? { label: stuckTool, tone: 'bad' }
    : stageAttention
  const hasDetails =
    Boolean(onExpandedChange) ||
    Boolean(model.sessionTitle) ||
    Boolean(lead?.runtimeSummary || lead?.runtime) ||
    (model.stageHistory?.length ?? 0) > 0 ||
    (model.milestones?.length ?? 0) > 0 ||
    Boolean(model.summary?.trim()) ||
    model.todos.length > 0 ||
    children.length > 0
  const runStart = lead?.startedAt ?? model.lastActivityAt
  const runEnd = terminal
    ? (lead?.finishedAt ?? model.lastActivityAt)
    : Math.max(now, runStart)
  const duration = formatRunDuration(runEnd - runStart)
  const syncHint = [
    `Last synced ${formatRelativeTime(model.lastActivityAt, now)}`,
    provenanceHint(lead),
  ]
    .filter(Boolean)
    .join(' · ')
  const activity = [lead?.currentTask, model.description].find(
    (text) => text && text !== title && text !== 'Working'
  )

  const titleNode = model.destination ? (
    <Link href={model.destination} className="hover:underline">
      {title}
    </Link>
  ) : (
    <button
      type="button"
      className="max-w-full text-left break-words hover:underline"
      onClick={() => onSelect?.(model.id)}
    >
      {title}
    </button>
  )
  return (
    <article
      data-shape={shape}
      data-attention={attention?.tone}
      className={cn(
        'live-delivery @container min-w-0',
        variant === 'embedded'
          ? 'py-3'
          : 'bg-card rounded-[18px] border p-4 @min-[30rem]:p-5',
        variant !== 'embedded' &&
          (attention?.tone === 'warn'
            ? 'border-warn/40'
            : attention?.tone === 'bad'
              ? 'border-bad/40'
              : 'border-line')
      )}
    >
      <header className="flex min-w-0 items-center gap-2 text-xs">
        <span className="flex min-w-0 items-center gap-2">
          {model.issueKey ? (
            <span className="text-fg shrink-0 font-mono font-medium">
              {model.issueKey}
            </span>
          ) : model.unplanned ? (
            <span className="text-fg-muted shrink-0">No Issue yet</span>
          ) : null}
          {model.projectName ? (
            <span
              className="text-fg-muted min-w-0 truncate"
              title={model.projectName}
            >
              {model.projectName}
            </span>
          ) : null}
        </span>
        <span
          className={cn(
            'ml-auto inline-flex items-center gap-1.5',
            stuckTool ? 'min-w-0 [overflow-wrap:anywhere]' : 'shrink-0'
          )}
        >
          {attention ? (
            <span
              aria-hidden
              className={cn(
                'size-2 shrink-0 rounded-full',
                attention.tone === 'warn' ? 'bg-warn' : 'bg-bad'
              )}
            />
          ) : (
            <Dot live={isLive} />
          )}
          <span
            className={cn(
              attention
                ? attention.tone === 'warn'
                  ? 'text-warn'
                  : 'text-bad'
                : isLive
                  ? 'text-good'
                  : 'text-fg-muted'
            )}
          >
            {attention && !terminal
              ? attention.label
              : idleUnplanned
                ? 'Idle'
                : cardStatusWord(model, lead)}
          </span>
          {stuckTool || idleUnplanned ? null : (
            <span
              suppressHydrationWarning
              data-testid="run-duration"
              className="text-fg-muted tabular-nums"
              title={`${terminal ? 'Ran for' : 'Running for'} ${duration}`}
            >
              <span aria-hidden>· </span>
              <span className="sr-only">
                {terminal ? 'Ran for ' : 'Running for '}
              </span>
              {duration}
            </span>
          )}
        </span>
        {hasDetails ? (
          <button
            type="button"
            onClick={() => {
              setExpanded(!expanded)
              onExpandedChange?.(!expanded)
            }}
            aria-expanded={expanded}
            aria-controls={id}
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${title}`}
            className="text-fg-muted hover:text-fg hover:bg-filled focus-visible:outline-info -my-2.5 -mr-2.5 flex size-11 shrink-0 items-center justify-center rounded-xl focus-visible:outline-2"
          >
            <ChevronDown
              className={cn(
                'size-[18px] transition-transform duration-200 motion-reduce:transition-none',
                expanded && 'rotate-180'
              )}
            />
          </button>
        ) : null}
      </header>

      <h3
        data-testid="agent-title"
        title={title}
        className="text-fg mt-2.5 line-clamp-2 text-base leading-[22px] font-semibold tracking-[-0.005em] break-words"
      >
        {titleNode}
      </h3>
      {model.launchedBy ? (
        <p
          data-testid="launched-by"
          className="text-fg-muted mt-1 min-w-0 text-xs [overflow-wrap:anywhere]"
        >
          Launched by {model.launchedBy}
        </p>
      ) : null}

      <div className="mt-3.5 space-y-3.5">
        {lead ? (
          <div className="flex min-w-0 items-center gap-1">
            <div className="min-w-0 flex-1">
              <AgentIdentity execution={lead} now={now} solo={!orchestrated} />
            </div>
            <DetailsLink execution={lead} onSelect={onSelect} />
          </div>
        ) : null}
        {orchestrated ? (
          <div className="border-line flex min-w-0 items-center gap-3 border-y py-3">
            {current.length ? (
              <span aria-hidden className="flex shrink-0 items-center ps-1.5">
                {current.slice(0, 4).map((child) => (
                  <span
                    key={child.id}
                    className="ring-card -ms-1.5 rounded-[10px] ring-2"
                  >
                    <AgentAvatar execution={child} size="sm" />
                  </span>
                ))}
                {current.length > 4 ? (
                  <span className="bg-filled text-fg-muted ring-card -ms-1.5 inline-flex h-7 min-w-7 items-center justify-center rounded-[10px] px-1 text-[11px] font-medium tabular-nums ring-2">
                    +{current.length - 4}
                  </span>
                ) : null}
              </span>
            ) : null}
            <span
              data-testid="agent-rollup"
              className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs tabular-nums"
            >
              <span className="text-fg text-[13px] font-medium">
                {rollup ||
                  `${current.length} ${current.length === 1 ? 'agent' : 'agents'}, none active`}
              </span>
            </span>
          </div>
        ) : null}

        {stageAttention && !stuckTool ? (
          <p
            role="status"
            className={cn(
              'flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-[13px] leading-[18px]',
              stageAttention.tone === 'warn' ? 'bg-warn-soft' : 'bg-bad-soft'
            )}
          >
            <AlertCircle
              aria-hidden
              className={cn(
                'mt-px size-4 shrink-0',
                stageAttention.tone === 'warn' ? 'text-warn' : 'text-bad'
              )}
            />
            <span className="text-fg min-w-0 break-words">
              {activity ?? stageAttention.label}
            </span>
          </p>
        ) : null}

        {model.pendingAccessRequests?.length ? (
          <section
            aria-label="Pending access requests"
            className="bg-warn-soft text-fg rounded-xl px-3 py-2.5 text-[13px] leading-[18px]"
          >
            <p className="font-medium">
              {model.pendingAccessRequests.length === 1
                ? '1 access request waiting on the orchestrator'
                : `${model.pendingAccessRequests.length} access requests waiting on the orchestrator`}
            </p>
            <ul className="text-fg-muted mt-1 space-y-0.5 text-xs">
              {model.pendingAccessRequests.map((request) => (
                <li key={request.id} className="break-words">
                  {request.capability}
                  {request.reason ? `: ${request.reason}` : ''}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {!model.terminal && model.taskCounts.total > 0 ? (
          <section aria-label="Implementation tasks">
            <TaskProgress counts={model.taskCounts} />
          </section>
        ) : null}

        {stuckTool ? null : (
          <footer
            data-testid="card-footer"
            className="flex min-w-0 items-center gap-3"
          >
            <div className="min-w-0 flex-1">
              {attention || idleUnplanned ? null : (
                <CurrentTaskLine
                  text={
                    lead?.activity?.text ??
                    activity ??
                    (orchestrated && !terminal
                      ? working > 0
                        ? `Coordinating ${working} ${working === 1 ? 'worker' : 'workers'}`
                        : 'Idle'
                      : null)
                  }
                  live={Boolean(lead?.live)}
                />
              )}
            </div>
            <time
              suppressHydrationWarning
              data-testid="last-sync"
              className="text-fg-muted ms-auto shrink-0 text-xs tabular-nums"
              dateTime={new Date(model.lastActivityAt * 1000).toISOString()}
              title={syncHint}
            >
              Synced {formatCompactRelativeTime(model.lastActivityAt, now)}
            </time>
          </footer>
        )}
      </div>

      {hasDetails ? (
        <Collapse open={expanded} id={id}>
          <div className="live-delivery-expand border-line -mx-4 mt-4 space-y-5 border-t px-4 pt-4 @min-[30rem]:-mx-5 @min-[30rem]:px-5">
            {detailsStatus}
            {model.sessionTitle ? (
              <p
                data-testid="session-title"
                className="text-fg text-[13px] leading-5 font-medium [overflow-wrap:anywhere]"
              >
                {model.sessionTitle}
              </p>
            ) : null}
            {lead ? <SessionFleetLine execution={lead} now={now} /> : null}
            <StageTrack
              history={model.stageHistory ?? []}
              terminal={terminal}
            />
            <MilestoneBadges
              milestones={model.milestones ?? []}
              runId={model.runId}
            />
            {model.summary?.trim() ? (
              <p className="text-fg-muted text-[13px] leading-5 [overflow-wrap:anywhere]">
                {model.summary}
              </p>
            ) : null}
            {lead && !showPlanMap ? (
              <LiveTodos todos={model.todos} owner={lead} workers={children} />
            ) : null}
            {showPlanMap ? (
              <>
                <PlanMap
                  todos={model.todos}
                  workers={own}
                  attempts={model.attempts ?? []}
                  now={now}
                  onSelect={onSelect}
                  accessRequests={model.pendingAccessRequests}
                  fold={fold}
                />
                <LiveWorkers
                  executions={others}
                  now={now}
                  onSelect={onSelect}
                />
              </>
            ) : orchestrated && shape === 'chain' ? (
              <WorkerTimeline
                executions={children}
                now={now}
                onSelect={onSelect}
                fold={fold}
              />
            ) : orchestrated ? (
              <LiveWorkers
                executions={children}
                now={now}
                onSelect={onSelect}
                fold={fold}
              />
            ) : null}
          </div>
        </Collapse>
      ) : null}
    </article>
  )
}

'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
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
  executionTree,
  LiveWorkers,
  WorkerTimeline,
} from './execution-list'
import { isIdleUnplannedCard } from './idle-card'
import { GoalSummary } from './goal-summary'
import { LiveTodos } from './live-todos'
import { StageTrack } from './stage-track'
import { MilestoneBadges } from './milestone-badges'
import { PlanMap } from './plan-map'
import { stuckToolLabel } from './row-face'
import { countsSummary, groupRows } from './row-status'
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
}: {
  model: PresenceCardModel
  now: number
  variant?: 'standalone' | 'embedded'
  onSelect?: (id: string) => void
}) {
  const [expanded, setExpanded] = useState(false)
  // Held here so the line stays open when the card changes its layout.
  const fold = useState(false)
  const id = useId()
  const { executions, terminal, title } = model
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
  const idleUnplanned = isIdleUnplannedCard(model, lead, children)
  const grouped = groupRows(children, now)
  // Queued workers and failed launches wait for the details.
  const { live, done, attention: troubled } = grouped.counts
  const shownCounts = [
    { id: 'running', count: live, text: 'running', dot: 'bg-good' },
    { id: 'done', count: done, text: 'done', dot: 'bg-fg-muted' },
    {
      id: 'attention',
      count: troubled,
      text: troubled === 1 ? 'needs attention' : 'need attention',
      dot: 'bg-warn',
    },
  ].filter(({ count }) => count > 0)
  const isLive =
    !idleUnplanned &&
    !terminal &&
    executions.some((execution) => execution.live)
  const { shape } = model
  const working = grouped.live.filter(
    (execution) => !peerIds.has(execution.id)
  ).length
  const orchestrated = shape !== 'solo' && children.length > 0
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

  const titleNode = onSelect ? (
    <button
      type="button"
      className="focus-visible:outline-info max-w-full rounded-sm text-left break-words hover:underline focus-visible:outline-2"
      onClick={() => onSelect(model.id)}
    >
      {title}
    </button>
  ) : (
    title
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
              {model.destination ? (
                <Link
                  href={model.destination}
                  className="focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2"
                >
                  {model.issueKey}
                </Link>
              ) : (
                model.issueKey
              )}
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
            onClick={() => setExpanded(!expanded)}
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
          <AgentIdentity execution={lead} now={now} solo={!orchestrated} />
        ) : null}
        {orchestrated ? (
          <div className="border-line flex min-w-0 items-center gap-3 border-y py-3">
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
            <span
              data-testid="agent-rollup"
              className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs tabular-nums"
            >
              {shownCounts.map(({ id, count, text, dot }) => (
                <span
                  key={id}
                  className="text-fg inline-flex items-center gap-1.5 text-[13px] font-medium"
                >
                  <span
                    aria-hidden
                    className={cn('size-2 shrink-0 rounded-full', dot)}
                  />
                  {count} {text}
                </span>
              ))}
              {shownCounts.length ? null : (
                <span className="text-fg text-[13px] font-medium">
                  {countsSummary(grouped.counts) ||
                    `${current.length} ${current.length === 1 ? 'agent' : 'agents'}, none active`}
                </span>
              )}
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
                    // Never the raw tool activity: it can be hours old.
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
            {model.sessionTitle ? (
              <div className="space-y-1">
                <p
                  data-testid="session-title"
                  className="text-fg text-[13px] leading-5 font-medium [overflow-wrap:anywhere]"
                >
                  {model.sessionTitle}
                </p>
                <GoalSummary
                  goalId={model.goalId ?? null}
                  summary={model.goalSummary}
                />
              </div>
            ) : null}
            {model.summary?.trim() ? (
              <p className="text-fg-muted text-[13px] leading-5 [overflow-wrap:anywhere]">
                {model.summary}
              </p>
            ) : null}
            <StageTrack
              history={model.stageHistory ?? []}
              terminal={terminal}
            />
            <MilestoneBadges
              milestones={model.milestones ?? []}
              runId={model.runId}
            />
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
            {lead ? <SessionFleetLine execution={lead} now={now} /> : null}
          </div>
        </Collapse>
      ) : null}
    </article>
  )
}

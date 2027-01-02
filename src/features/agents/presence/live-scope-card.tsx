'use client'

import Link from 'next/link'
import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from '@/components/ui/icons'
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
  foldAgents,
  LiveWorkers,
  WorkerTimeline,
} from './execution-list'
import { isIdleUnplannedCard } from './idle-card'
import { GoalSummary } from './goal-summary'
import { LiveTodos } from './live-todos'
import { LatestMilestone } from './latest-milestone'
import { PlanMap } from './plan-map'
import { stuckToolLabel } from './row-face'
import { RunTime } from './run-time'
import { countsSummary } from './row-status'
import { SwapText } from './swap-text'
import { TaskProgress } from './task-blocks'
import type {
  PresenceCardModel,
  PresenceExecution,
  PresenceStage,
} from './types'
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

const STAGE_WORDS: Record<PresenceStage, string> = {
  planning: 'Planning',
  implementing: 'Implementing',
  verifying: 'Verifying',
  reviewing: 'Reviewing',
  blocked: 'Blocked',
  waiting: 'Waiting on you',
}

/**
 * The card's status: the stage of the work while it is open. A stuck tool or
 * an idle card says so instead.
 */
export function cardStatusWord(
  model: Pick<PresenceCardModel, 'terminal' | 'status' | 'stage'>,
  lead: PresenceExecution | undefined
): string {
  if (model.terminal) return model.status === 'Completed' ? 'Done' : 'Stopped'
  if (lead?.queued) return 'Queued'
  return model.stage ? STAGE_WORDS[model.stage] : 'Working'
}

/** Activity this soon after the agent stopped still belongs to stopping. */
const HELD_GRACE_SECONDS = 60

/**
 * Whether an agent that said it is waiting or blocked still is. The tool's own
 * question settles it; otherwise it has moved on once it worked again, because
 * agents often forget to say so.
 */
export function isStillHeld(
  model: Pick<PresenceCardModel, 'stageHistory' | 'lastActivityAt'>,
  lead: PresenceExecution | undefined
): boolean {
  const reason = lead?.runtimeSummary?.waiting?.reason
  if (reason === 'approval' || reason === 'input') return true
  const since = Date.parse(model.stageHistory?.at(-1)?.at ?? '') / 1000
  if (!Number.isFinite(since)) return true
  return model.lastActivityAt <= since + HELD_GRACE_SECONDS
}

const ATTENTION = {
  waiting: { label: 'Waiting on you', tone: 'warn' },
  blocked: { label: 'Blocked', tone: 'bad' },
} as const

/**
 * One Run on Live, kept short: the Goal or work it serves, how long it has
 * run, who leads it, its workers as an avatar strip, and a footer with what
 * it is doing and when it last synced. Machine, telemetry and tokens sit in
 * the expanded details.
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
  // The ones at work come first, so their logos are always among those shown.
  const current = children
    .filter(
      (execution) =>
        !execution.supersededBy || !childIds.has(execution.supersededBy)
    )
    .sort((a, b) => Number(b.live) - Number(a.live))
  const logos = model.workerLogos ?? {
    shown: current.slice(0, 4),
    more: Math.max(current.length - 4, 0),
  }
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
  // Queued workers and failed launches wait for the details.
  // Level 1 `failed` also holds launches that never started, so it is not
  // called "need attention".
  const counts = agentCounts
    ? {
        live: agentCounts.running,
        queued: agentCounts.queued,
        attention: 0,
        done: agentCounts.finished,
        quiet: 0,
        stopped: 0,
      }
    : grouped.counts
  const { live, done, stopped, attention: troubled } = counts
  const shownCounts = [
    { id: 'running', count: live, text: 'running', dot: 'bg-good' },
    { id: 'done', count: done, text: 'done', dot: 'bg-fg-muted' },
    {
      id: 'attention',
      count: troubled,
      text: troubled === 1 ? 'needs attention' : 'need attention',
      dot: 'bg-warn',
    },
    { id: 'stopped', count: stopped, text: 'stopped', dot: 'bg-fg-muted' },
    {
      id: 'failed',
      count: agentCounts?.failed ?? 0,
      text: 'failed',
      dot: 'bg-warn',
    },
  ].filter(({ count }) => count > 0)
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
  const held = model.stage === 'waiting' || model.stage === 'blocked'
  const stillHeld = held && isStillHeld(model, lead)
  const stageAttention =
    stillHeld && (model.stage === 'waiting' || model.stage === 'blocked')
      ? ATTENTION[model.stage]
      : null
  const attention = stuckTool
    ? { label: stuckTool, tone: 'bad' }
    : stageAttention
  const hasDetails =
    Boolean(onExpandedChange) ||
    Boolean(model.sessionTitle || model.goalId) ||
    Boolean(lead?.runtimeSummary || lead?.runtime) ||
    Boolean(model.summary?.trim()) ||
    model.todos.length > 0 ||
    children.length > 0
  const runStart = lead?.startedAt ?? model.lastActivityAt
  const runEnd = terminal ? (lead?.finishedAt ?? model.lastActivityAt) : null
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
        <span className="flex shrink-0 items-center gap-2">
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
              className="text-fg-muted max-w-40 truncate"
              title={model.projectName}
            >
              {model.projectName}
            </span>
          ) : null}
        </span>
        <span
          className={cn(
            'ml-auto flex min-w-0 items-center justify-end gap-x-1 gap-y-0.5',
            stuckTool ? '[overflow-wrap:anywhere]' : 'flex-wrap'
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
            data-testid="card-status"
          >
            <SwapText
              value={
                attention && !terminal
                  ? attention.label
                  : idleUnplanned
                    ? 'Idle'
                    : cardStatusWord(
                        held && !stillHeld ? { ...model, stage: null } : model,
                        lead
                      )
              }
            />
          </span>
          {stuckTool || idleUnplanned ? null : (
            <LatestMilestone
              milestones={model.milestones ?? []}
              runId={model.runId}
            />
          )}
          {stuckTool || idleUnplanned ? null : (
            <RunTime
              startedAt={runStart}
              endedAt={runEnd}
              now={now}
              live={isLive}
            />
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
          <AgentIdentity execution={lead} now={now} solo={!orchestrated} />
        ) : null}
        {orchestrated ? (
          <div className="border-line flex min-w-0 items-center gap-3 border-y py-3">
            {logos.shown.length ? (
              <span aria-hidden className="flex shrink-0 items-center ps-1.5">
                {logos.shown.map((child) => (
                  <span
                    key={child.id}
                    className="ring-card -ms-1.5 rounded-[10px] ring-2"
                  >
                    <AgentAvatar execution={child} size="sm" />
                  </span>
                ))}
                {logos.more ? (
                  <span className="bg-filled text-fg-muted ring-card -ms-1.5 inline-flex h-7 min-w-7 items-center justify-center rounded-[10px] px-1 text-[11px] font-medium tabular-nums ring-2">
                    +{logos.more}
                  </span>
                ) : null}
              </span>
            ) : null}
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
                  <span>
                    <SwapText value={count} className="tabular-nums" /> {text}
                  </span>
                </span>
              ))}
              {shownCounts.length ? null : (
                <span className="text-fg text-[13px] font-medium">
                  {countsSummary(counts) ||
                    `${current.length} ${current.length === 1 ? 'agent' : 'agents'}, none active`}
                </span>
              )}
            </span>
          </div>
        ) : null}

        {!model.terminal && model.taskCounts.total > 0 ? (
          <section aria-label="Implementation tasks">
            <TaskProgress
              counts={model.taskCounts}
              live={Boolean(lead?.live)}
            />
          </section>
        ) : null}

        {stuckTool ? null : (
          <footer
            data-testid="card-footer"
            className="flex min-w-0 items-center gap-3"
          >
            <div className="min-w-0 flex-1">
              {idleUnplanned ? null : (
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
            {detailsStatus}
            {model.sessionTitle || model.goalId ? (
              <div className="space-y-1">
                {model.sessionTitle ? (
                  <p
                    data-testid="session-title"
                    className="text-fg text-[13px] leading-5 font-medium [overflow-wrap:anywhere]"
                  >
                    {model.sessionTitle}
                  </p>
                ) : null}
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
            {lead ? (
              <SessionFleetLine
                execution={lead}
                now={now}
                showMachine={false}
              />
            ) : null}
          </div>
        </Collapse>
      ) : null}
    </article>
  )
}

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
import { AgentAvatar, AgentIdentity, CurrentTaskLine } from './agent-row'
import {
  Collapse,
  DetailsLink,
  EarlierAgents,
  isFinished,
  LiveWorkers,
  WorkerTimeline,
} from './execution-list'
import { LiveTodos } from './live-todos'
import { StageTrack } from './stage-track'
import { MilestoneBadges } from './milestone-badges'
import { PlanMap } from './plan-map'
import { countsSummary, groupRows, quietDisclosureLabel } from './row-status'
import { TaskProgress } from './task-blocks'
import type { PresenceCardModel } from './types'
import './live-delivery.css'

function Dot({ live }: { live: boolean }) {
  return (
    <span aria-hidden className="relative inline-flex size-2">
      {live ? <span className="live-delivery-ping" /> : null}
      <span
        className={cn(
          'relative size-2 rounded-full',
          live ? 'bg-good' : 'bg-fg-subtle'
        )}
      />
    </span>
  )
}

const ATTENTION = {
  waiting: { label: 'Waiting on you', tone: 'warn' },
  blocked: { label: 'Blocked', tone: 'bad' },
} as const

/**
 * One Run on Live: the Issue it serves, who leads it, the stage it is in,
 * what it is doing now and how far along it is. Workers stay folded behind
 * an avatar strip until the card is expanded.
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
  const id = useId()
  const { executions, terminal, title } = model
  const lead =
    executions.find((execution) => execution.parentId == null) ?? executions[0]
  const children = executions.filter((execution) => execution !== lead)
  const grouped = groupRows(children, now)
  const rollup = countsSummary(grouped.counts)
  const isLive = Boolean(lead?.live) && !terminal
  const { shape } = model
  const orchestrated = shape !== 'solo' && children.length > 0
  const showPlanMap = orchestrated && model.todos.length > 0
  // A chain keeps finished steps on its timeline, so Earlier would repeat them.
  const earlier = shape === 'chain' ? [] : children
  const attention =
    model.stage === 'waiting' || model.stage === 'blocked'
      ? ATTENTION[model.stage]
      : null
  const hasDetails =
    Boolean(model.summary?.trim()) ||
    model.todos.length > 0 ||
    children.length > 0 ||
    earlier.some(isFinished)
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
        <span className="ml-auto inline-flex shrink-0 items-center gap-1.5">
          {attention ? (
            <span
              aria-hidden
              className={cn(
                'size-2 rounded-full',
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
            {attention && !terminal ? attention.label : model.status}
          </span>
          <time
            suppressHydrationWarning
            className="text-fg-muted tabular-nums"
            dateTime={new Date(model.lastActivityAt * 1000).toISOString()}
            title={`Last updated ${formatRelativeTime(model.lastActivityAt, now)}`}
          >
            <span aria-hidden>· </span>
            <span className="sr-only">Last updated </span>
            {formatCompactRelativeTime(model.lastActivityAt, now)}
          </time>
        </span>
        {hasDetails ? (
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            aria-controls={id}
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${title}`}
            className="text-fg-muted hover:text-fg hover:bg-surface-2 focus-visible:outline-info -my-2.5 -mr-2.5 flex size-11 shrink-0 items-center justify-center rounded-xl focus-visible:outline-2"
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

      <div className="mt-3.5 space-y-3.5">
        {lead ? (
          <div className="flex min-w-0 items-center gap-1">
            <div className="min-w-0 flex-1">
              <AgentIdentity execution={lead} now={now} />
            </div>
            <DetailsLink execution={lead} onSelect={onSelect} />
          </div>
        ) : null}
        {lead ? <SessionFleetLine execution={lead} now={now} /> : null}

        {orchestrated ? (
          <div className="border-line flex min-w-0 items-center gap-3 border-y py-3">
            <span aria-hidden className="flex shrink-0 items-center ps-1.5">
              {children.slice(0, 4).map((child) => (
                <span
                  key={child.id}
                  className="ring-card -ms-1.5 rounded-[10px] ring-2"
                >
                  <AgentAvatar execution={child} size="sm" />
                </span>
              ))}
              {children.length > 4 ? (
                <span className="bg-surface-2 text-fg-muted ring-card -ms-1.5 inline-flex h-7 min-w-7 items-center justify-center rounded-[10px] px-1 text-[11px] font-medium tabular-nums ring-2">
                  +{children.length - 4}
                </span>
              ) : null}
            </span>
            <span
              data-testid="agent-rollup"
              className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-xs tabular-nums"
            >
              <span className="text-fg text-[13px] font-medium">
                {rollup || `${children.length} ${children.length === 1 ? 'agent' : 'agents'}, none active`}
              </span>
              {grouped.counts.quiet ? (
                <span className="text-fg-muted ms-auto">
                  {quietDisclosureLabel(grouped.quiet, grouped.statuses)}
                </span>
              ) : null}
            </span>
          </div>
        ) : null}

        <StageTrack
          history={model.stageHistory ?? []}
          terminal={terminal}
        />
        <MilestoneBadges
          milestones={model.milestones ?? []}
          runId={model.runId}
        />

        {attention ? (
          <p
            role="status"
            className={cn(
              'flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-[13px] leading-[18px]',
              attention.tone === 'warn' ? 'bg-warn-soft' : 'bg-bad-soft'
            )}
          >
            <AlertCircle
              aria-hidden
              className={cn(
                'mt-px size-4 shrink-0',
                attention.tone === 'warn' ? 'text-warn' : 'text-bad'
              )}
            />
            <span className="text-fg min-w-0 break-words">
              {activity ?? attention.label}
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

        {attention ? null : lead?.activity ? (
          <CurrentTaskLine
            text={lead.activity.text}
            live={Boolean(lead.live)}
            at={lead.activity.at}
            now={now}
          />
        ) : (
          <CurrentTaskLine text={activity ?? null} live={Boolean(lead?.live)} />
        )}

        {!model.terminal && model.taskCounts.total > 0 ? (
          <section aria-label="Implementation tasks">
            <TaskProgress counts={model.taskCounts} />
          </section>
        ) : null}
      </div>

      {hasDetails ? (
        <Collapse open={expanded} id={id}>
          <div className="live-delivery-expand border-line -mx-4 mt-4 space-y-5 border-t px-4 pt-4 @min-[30rem]:-mx-5 @min-[30rem]:px-5">
            {model.summary?.trim() ? (
              <p className="text-fg-muted text-[13px] leading-5 [overflow-wrap:anywhere]">
                {model.summary}
              </p>
            ) : null}
            {lead && !showPlanMap ? (
              <LiveTodos todos={model.todos} owner={lead} workers={children} />
            ) : null}
            {showPlanMap ? (
              <PlanMap
                todos={model.todos}
                workers={children}
                attempts={model.attempts ?? []}
                now={now}
                onSelect={onSelect}
                accessRequests={model.pendingAccessRequests}
              />
            ) : orchestrated && shape === 'chain' ? (
              <WorkerTimeline
                executions={children}
                now={now}
                onSelect={onSelect}
              />
            ) : orchestrated ? (
              <LiveWorkers
                executions={children}
                now={now}
                onSelect={onSelect}
              />
            ) : null}
            {!showPlanMap ? (
              <EarlierAgents
                executions={earlier}
                now={now}
                onSelect={onSelect}
              />
            ) : null}
          </div>
        </Collapse>
      ) : null}
    </article>
  )
}

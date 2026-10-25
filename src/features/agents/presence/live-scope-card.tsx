'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
import { ChevronDown } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import {
  formatCompactRelativeTime,
  formatRelativeTime,
} from '@/features/agents/polling/relative-time'
import { AgentAvatar, AgentRow, CurrentTaskLine } from './agent-row'
import {
  Collapse,
  DetailsLink,
  EarlierAgents,
  isFinished,
  LiveWorkers,
  WorkerTimeline,
} from './execution-list'
import { LiveTodos } from './live-todos'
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
  const liveCount = executions.filter((execution) => execution.live).length
  const doneCount = executions.filter(isFinished).length
  const isLive = liveCount > 0 && !terminal
  const { shape } = model
  const orchestrated = shape !== 'solo' && children.length > 0
  // A chain keeps finished steps on its timeline, so Earlier would repeat them.
  const earlier = shape === 'chain' ? [] : children
  const hasDetails =
    Boolean(model.summary?.trim()) ||
    model.todos.length > 0 ||
    children.length > 0 ||
    earlier.some(isFinished)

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
      className={cn(
        'live-delivery @container min-w-0',
        variant === 'embedded'
          ? 'py-3'
          : 'border-line bg-card rounded-2xl border p-4 @min-[30rem]:p-5'
      )}
    >
      <header className="flex min-w-0 items-center gap-2 text-xs">
        <span className="flex min-w-0 items-center gap-1.5">
          {model.projectName ? (
            <span
              className="text-fg-muted min-w-0 truncate"
              title={model.projectName}
            >
              {model.projectName}
            </span>
          ) : null}
          {model.projectName && model.issueKey ? (
            <span aria-hidden className="text-fg-subtle">
              ·
            </span>
          ) : null}
          {model.issueKey ? (
            <span className="text-fg shrink-0 font-mono">{model.issueKey}</span>
          ) : null}
        </span>
        <span className="ml-auto inline-flex shrink-0 items-center gap-1.5">
          <Dot live={isLive} />
          <span className={isLive ? 'text-good' : 'text-fg-muted'}>
            {model.status}
          </span>
          <time
            suppressHydrationWarning
            className="text-fg-muted tabular-nums"
            dateTime={new Date(model.lastActivityAt * 1000).toISOString()}
            title={`Last updated ${formatRelativeTime(model.lastActivityAt, now)}`}
          >
            <span className="sr-only @min-[26rem]:not-sr-only">
              Last updated{' '}
            </span>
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
            className="text-fg-muted hover:text-fg focus-visible:outline-info -mr-1 flex size-8 shrink-0 items-center justify-center rounded-lg focus-visible:outline-2"
          >
            <ChevronDown
              className={cn(
                'size-4 transition-transform duration-200 motion-reduce:transition-none',
                expanded && 'rotate-180'
              )}
            />
          </button>
        ) : null}
      </header>

      <div className="mt-3 space-y-3">
        {lead ? (
          <AgentRow
            execution={lead}
            now={now}
            titleNode={titleNode}
            trailing={
              <>
                <DetailsLink execution={lead} onSelect={onSelect} />
              </>
            }
          />
        ) : null}

        {orchestrated ? (
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden className="flex shrink-0 -space-x-1">
              {children.slice(0, 5).map((child) => (
                <AgentAvatar key={child.id} execution={child} size="sm" />
              ))}
            </span>
            <span
              data-testid="agent-rollup"
              className="text-fg-muted min-w-0 text-xs tabular-nums"
            >
              {executions.length} agents · {liveCount} live · {doneCount} done
              {children.length > 5 ? ` · +${children.length - 5}` : ''}
            </span>
          </div>
        ) : null}

        <div
          className="flex min-w-0 flex-wrap items-center gap-2"
          aria-label="Current work"
        >
          <span
            className={cn(
              'shrink-0 rounded-full px-2 py-0.5 text-xs',
              model.phase.tone === 'good'
                ? 'bg-good-soft text-fg'
                : model.phase.tone === 'bad'
                  ? 'bg-bad-soft text-fg'
                  : 'bg-surface-2 text-fg-muted'
            )}
          >
            {model.phase.label}
          </span>
          <div className="min-w-0 flex-1">
            <CurrentTaskLine
              text={
                (lead?.currentTask ?? model.description) === lead?.title
                  ? null
                  : (lead?.currentTask ?? model.description)
              }
              live={Boolean(lead?.live)}
            />
          </div>
        </div>

        {model.taskCounts.total > 0 ? (
          <section aria-label="Implementation tasks">
            <TaskProgress counts={model.taskCounts} />
          </section>
        ) : null}

      </div>

      {hasDetails ? (
        <Collapse open={expanded} id={id}>
          <div className="live-delivery-expand border-line mt-4 space-y-4 border-t pt-4">
            {model.summary?.trim() ? (
              <p className="text-fg-muted text-sm">{model.summary}</p>
            ) : null}
            {lead ? <LiveTodos todos={model.todos} owner={lead} /> : null}
            {orchestrated && shape === 'chain' ? (
              <WorkerTimeline executions={children} now={now} onSelect={onSelect} />
            ) : orchestrated ? (
              <LiveWorkers executions={children} now={now} onSelect={onSelect} />
            ) : null}
            <EarlierAgents executions={earlier} now={now} onSelect={onSelect} />
          </div>
        </Collapse>
      ) : null}
    </article>
  )
}

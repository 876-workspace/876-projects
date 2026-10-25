'use client'

import Link from 'next/link'
import { useId, useState } from 'react'
import { ChevronDown } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import {
  formatCompactRelativeTime,
  formatRelativeTime,
} from '@/features/agents/polling/relative-time'
import { AgentRow, ExecutionHarnessChip } from './agent-row'
import { ExecutionList } from './execution-list'
import { LiveTodos } from './live-todos'
import { TaskBlocks, taskBlockLabel } from './task-blocks'
import type { PresenceCardModel } from './types'
import './live-delivery.css'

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
  const live = executions.filter((execution) => execution.live)
  const isLive = live.length > 0 && !terminal
  const embedded = variant === 'embedded'
  return (
    <article
      className={
        embedded
          ? 'live-delivery @container min-w-0 pt-2 pb-4'
          : 'live-delivery border-line bg-card @container min-w-0 rounded-[20px] border px-5 pt-2 pb-5'
      }
    >
      <header>
        <div className="flex min-w-0 items-center gap-1 text-xs @min-[26rem]:flex-wrap @min-[26rem]:gap-x-2 @min-[26rem]:gap-y-1">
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
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 @min-[26rem]:gap-1.5">
            <span
              aria-hidden
              className={cn(
                'size-1.5 rounded-full',
                isLive
                  ? 'bg-good motion-safe:animate-pulse motion-reduce:animate-none'
                  : 'bg-fg-subtle'
              )}
            />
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
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            aria-controls={expanded ? id : undefined}
            aria-label={`${expanded ? 'Collapse' : 'Expand'} ${title}`}
            className="focus-visible:outline-info flex h-11 w-7 shrink-0 items-center justify-center rounded focus-visible:outline-2 @min-[26rem]:w-11"
          >
            <ChevronDown
              className={cn(
                'size-4 transition-transform motion-reduce:transition-none',
                expanded && 'rotate-180'
              )}
            />
          </button>
        </div>
        <h3
          className="text-fg mt-2 line-clamp-2 text-lg leading-6 font-semibold"
          title={title}
        >
          {model.destination ? (
            <Link href={model.destination} className="hover:underline">
              {title}
            </Link>
          ) : (
            <button
              type="button"
              className="text-left hover:underline"
              onClick={() => onSelect?.(model.id)}
            >
              {title}
            </button>
          )}
        </h3>
      </header>
      <div
        className="mt-3 flex min-w-0 flex-col items-start gap-1.5 @min-[30rem]:flex-row @min-[30rem]:items-center @min-[30rem]:gap-2"
        aria-label="Current work"
      >
        <span
          className={cn(
            'shrink-0 rounded-full px-2 py-1 text-xs',
            model.phase.tone === 'good'
              ? 'bg-good-soft text-fg'
              : model.phase.tone === 'bad'
                ? 'bg-bad-soft text-fg'
                : 'bg-surface-2 text-fg-muted'
          )}
        >
          {model.phase.label}
        </span>
        <span
          className={cn(
            'text-fg-muted min-w-0 text-sm',
            expanded
              ? 'break-words whitespace-normal'
              : 'line-clamp-2 break-words @min-[30rem]:line-clamp-1'
          )}
          title={model.description}
        >
          {model.description}
        </span>
      </div>
      {lead ? (
        <div className="mt-3 min-w-0">
          <AgentRow
            execution={lead}
            now={now}
            executingCount={isLive ? live.length : undefined}
          />
        </div>
      ) : null}
      {children.length ? (
        <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-fg-muted text-xs">
            Subagents {children.length} ·{' '}
            {children.filter((execution) => execution.live).length} live
          </span>
          {children.slice(0, 4).map((execution) => (
            <ExecutionHarnessChip
              key={execution.id}
              execution={execution}
              now={now}
            />
          ))}
          {children.length > 4 ? (
            <span className="text-fg-muted text-xs">
              +{children.length - 4}
            </span>
          ) : null}
        </div>
      ) : null}
      {expanded ? (
        <div
          id={id}
          className="live-delivery-expand border-line mt-3 space-y-3 border-t pt-3"
        >
          {model.summary?.trim() ? (
            <p className="text-fg-muted text-sm">{model.summary}</p>
          ) : null}
          <ExecutionList
            executions={executions}
            now={now}
            onSelect={onSelect}
          />
          <LiveTodos todos={model.todos} />
        </div>
      ) : null}
      {model.taskCounts.total > 0 ? (
        <section aria-label="Implementation tasks" className="mt-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0 flex-1">
              <TaskBlocks counts={model.taskCounts} />
            </div>
            <span className="text-fg-muted shrink-0 text-xs tabular-nums">
              {taskBlockLabel(model.taskCounts)}
            </span>
          </div>
        </section>
      ) : null}
    </article>
  )
}

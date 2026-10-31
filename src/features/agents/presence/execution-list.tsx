'use client'

import { useId, useState } from 'react'
import { ChevronDown, ChevronRight } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import {
  formatDuration,
  formatRelativeTime,
} from '@/features/agents/polling/relative-time'
import {
  AgentRow,
  agentAccentStyle,
  CurrentTaskLine,
  ReportMarker,
} from './agent-row'
import { LiveTodos } from './live-todos'
import { TaskProgress } from './task-blocks'
import type { PresenceExecution, PresenceState } from './types'

export const STATE_LABELS: Record<PresenceState, string> = {
  live: 'Live',
  quiet: 'No progress reported',
  lost: 'Telemetry lost',
  inactive: 'No recent activity',
  ended: 'Ended',
}

const STAGE_LABELS = {
  planning: 'Planning',
  implementing: 'Implementing',
  verifying: 'Verifying',
  reviewing: 'Reviewing',
  blocked: 'Blocked',
  waiting: 'Waiting',
} as const

export const isFinished = (execution: PresenceExecution) =>
  execution.state === 'ended'

export function executionTree(executions: PresenceExecution[]) {
  const byId = new Map(executions.map((execution) => [execution.id, execution]))
  const seen = new Set<string>()
  const rows: { execution: PresenceExecution; depth: number }[] = []
  function visit(execution: PresenceExecution, depth: number) {
    if (seen.has(execution.id)) return
    seen.add(execution.id)
    rows.push({ execution, depth })
    for (const child of executions)
      if (child.parentId === execution.id) visit(child, depth + 1)
  }
  for (const execution of executions)
    if (!execution.parentId || !byId.has(execution.parentId))
      visit(execution, 0)
  for (const execution of executions) visit(execution, 0)
  return rows
}

/**
 * Animated open/close wrapper. Content mounts on first open and then stays so
 * the collapse can animate; `inert` removes it from focus and the a11y tree.
 */
export function Collapse({
  open,
  id,
  children,
}: {
  open: boolean
  id?: string
  children: React.ReactNode
}) {
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)
  return (
    <div
      id={id}
      data-open={open}
      inert={!open}
      className="live-delivery-collapse"
    >
      <div>{mounted ? children : null}</div>
    </div>
  )
}

export function DetailsLink({
  execution,
  onSelect,
}: {
  execution: PresenceExecution
  onSelect?: (id: string) => void
}) {
  if (!onSelect) return null
  return (
    <button
      type="button"
      onClick={() => onSelect(execution.id)}
      className="text-fg-muted hover:text-fg hover:bg-surface-2 focus-visible:outline-info inline-flex size-11 shrink-0 items-center justify-center rounded-xl focus-visible:outline-2"
      aria-label={`Open ${execution.role ?? 'agent'} session`}
      title="Open session"
    >
      <ChevronRight aria-hidden className="size-4" />
    </button>
  )
}

function Chevron({ open }: { open: boolean }) {
  return (
    <ChevronDown
      aria-hidden
      className={cn(
        'size-4 transition-transform duration-200 motion-reduce:transition-none',
        open && 'rotate-180'
      )}
    />
  )
}

/** Small uppercase section label shared by every worker list. */
export const SECTION_LABEL =
  'text-fg-muted text-[11px] font-semibold tracking-[0.06em] uppercase'

/**
 * One worker as a flat row, never a card: a rail tinted with the agent's brand
 * accent (strong while live), indented a step per level up to two. The row
 * carries identity, current task, progress and its own todos.
 */
export function WorkerRow({
  execution,
  depth,
  now,
  onSelect,
  as: Tag = 'li',
  className,
  rail = true,
}: {
  execution: PresenceExecution
  depth: number
  now: number
  onSelect?: (id: string) => void
  as?: 'li' | 'div'
  className?: string
  /** Off when a parent already draws the rail, like the run timeline. */
  rail?: boolean
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const hasTodos = execution.todos.length > 0
  const activeLine =
    execution.currentTask && execution.currentTask !== execution.title
      ? execution.currentTask
      : null
  const stageLabel =
    execution.stage && !isFinished(execution)
      ? STAGE_LABELS[execution.stage]
      : null
  const expandable = hasTodos || Boolean(activeLine || stageLabel || onSelect)
  return (
    <Tag
      data-depth={depth}
      data-live={execution.live}
      style={{
        ...agentAccentStyle(execution),
        ...(depth > 0
          ? { marginInlineStart: Math.min(depth, 2) * 12 }
          : undefined),
      }}
      className={cn('min-w-0', rail && 'agent-rail ps-3', className)}
    >
      <AgentRow
        execution={execution}
        now={now}
        size="sm"
        titleNode={
          onSelect ? (
            <button
              type="button"
              className="text-left [overflow-wrap:anywhere] hover:underline"
              onClick={() => onSelect(execution.id)}
            >
              {execution.title}
            </button>
          ) : undefined
        }
        trailing={
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-1">
            {execution.state === 'live' ||
            execution.state === 'ended' ? null : (
              <span className="text-fg-muted text-xs">
                {STATE_LABELS[execution.state]}
              </span>
            )}
            {expandable ? (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={id}
                aria-label={`${open ? 'Hide' : 'Show'} ${hasTodos ? 'todos' : 'details'} for ${execution.title}`}
                onClick={() => setOpen(!open)}
                className="text-fg-muted hover:text-fg hover:bg-surface-2 focus-visible:outline-info -my-2 flex size-11 items-center justify-center rounded-lg focus-visible:outline-2"
              >
                <Chevron open={open} />
              </button>
            ) : null}
          </div>
        }
      />
      <div className="mt-2 space-y-2 ps-10">
        {isFinished(execution) ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-fg-muted min-w-0 text-xs [overflow-wrap:anywhere]">
              {[
                execution.outcome?.replaceAll('_', ' '),
                finishedLine(execution, now),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <ReportMarker execution={execution} />
          </div>
        ) : null}
        {execution.activity && !isFinished(execution) ? (
          <CurrentTaskLine
            text={execution.activity.text}
            live={execution.live}
            at={execution.activity.at}
            now={now}
          />
        ) : (
          <CurrentTaskLine
            text={
              execution.currentTask === execution.title
                ? null
                : execution.currentTask
            }
            live={execution.live}
          />
        )}
        {execution.assignment?.task ||
        execution.assignment?.brief ||
        execution.runtime ? (
          <p className="text-fg-muted min-w-0 text-xs [overflow-wrap:anywhere]">
            {[
              execution.assignment?.task
                ? `Task: ${execution.assignment.task.title}`
                : null,
              execution.assignment?.brief
                ? `Brief: ${execution.assignment.brief.title}`
                : null,
              execution.runtime
                ? `Runtime: ${execution.runtime.provider} (${execution.runtime.authority})`
                : null,
              execution.runtime?.accessMode
                ? `Access: ${execution.runtime.accessMode}`
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        ) : null}
        {!isFinished(execution) ? (
          <TaskProgress
            counts={execution.taskCounts}
            label={`${execution.title} tasks`}
          />
        ) : null}
      </div>
      {expandable ? (
        <Collapse open={open} id={id}>
          <div className="space-y-3 ps-10 pt-3">
            {stageLabel ? (
              <p className="text-fg-muted text-xs">Stage: {stageLabel}</p>
            ) : null}
            {activeLine ? (
              <p className="text-fg text-[13px] leading-5 [overflow-wrap:anywhere]">
                Now: {activeLine}
              </p>
            ) : null}
            {hasTodos ? (
              <LiveTodos todos={execution.todos} owner={execution} />
            ) : null}
            {onSelect ? (
              <button
                type="button"
                onClick={() => onSelect(execution.id)}
                className="text-info hover:bg-surface-2 focus-visible:outline-info -ms-2 inline-flex min-h-11 items-center rounded-lg px-2 text-sm focus-visible:outline-2"
              >
                Open session
              </button>
            ) : null}
          </div>
        </Collapse>
      ) : null}
    </Tag>
  )
}

/** Workers that are still running (not ended), nested by parent. */
export function LiveWorkers({
  executions,
  now,
  onSelect,
}: {
  executions: PresenceExecution[]
  now: number
  onSelect?: (id: string) => void
}) {
  const current = executions.filter((execution) => !isFinished(execution))
  if (!current.length) return null
  return (
    <section aria-label="Current" data-testid="agent-workers">
      <h4 className={cn(SECTION_LABEL, 'mb-3')}>
        Agents{' '}
        <span className="font-normal tracking-normal normal-case">
          · {current.length} open
        </span>
      </h4>
      <ol className="space-y-4">
        {executionTree(current).map(({ execution, depth }) => (
          <WorkerRow
            key={execution.id}
            execution={execution}
            depth={depth}
            now={now}
            onSelect={onSelect}
          />
        ))}
      </ol>
    </section>
  )
}

function finishedLine(execution: PresenceExecution, now: number): string {
  const finished =
    execution.finishedAt != null
      ? `finished ${formatRelativeTime(execution.finishedAt, now)}`
      : null
  const duration = formatDuration(
    Math.max(0, (execution.finishedAt ?? now) - execution.startedAt)
  )
  return [finished, duration].filter(Boolean).join(' · ')
}

function FinishedRow({
  execution,
  now,
  onSelect,
}: {
  execution: PresenceExecution
  now: number
  onSelect?: (id: string) => void
}) {
  return (
    <WorkerRow
      execution={execution}
      depth={execution.depth}
      now={now}
      onSelect={onSelect}
      className="live-delivery-settle"
    />
  )
}

/** Disclosure for stopped agents: "Earlier · N finished". */
export function EarlierAgents({
  executions,
  now,
  onSelect,
}: {
  executions: PresenceExecution[]
  now: number
  onSelect?: (id: string) => void
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const finished = executions
    .filter(isFinished)
    .sort(
      (a, b) =>
        (b.finishedAt ?? -1) - (a.finishedAt ?? -1) || a.id.localeCompare(b.id)
    )
  if (!finished.length) return null
  return (
    <section aria-label="Earlier agents">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={id}
        className={cn(
          SECTION_LABEL,
          'hover:text-fg focus-visible:outline-info flex min-h-8 items-center gap-1.5 rounded focus-visible:outline-2'
        )}
      >
        <span>
          Earlier{' '}
          <span className="font-normal tracking-normal normal-case">
            · {finished.length} finished
          </span>
        </span>
        <Chevron open={open} />
      </button>
      <Collapse open={open} id={id}>
        <ol className="space-y-4 pt-3">
          {finished.map((execution) => (
            <FinishedRow
              key={execution.id}
              execution={execution}
              now={now}
              onSelect={onSelect}
            />
          ))}
        </ol>
      </Collapse>
    </section>
  )
}

const STEP_DOT: Record<PresenceState, string> = {
  live: 'bg-good',
  quiet: 'bg-warn',
  lost: 'bg-warn',
  inactive: 'bg-fg-subtle',
  ended: 'bg-fg-subtle',
}

/**
 * Chain workflow: every worker as a step on a vertical timeline (connector
 * line, step dots), in start order. Finished steps stay here with their
 * report marker instead of moving to Earlier.
 */
export function WorkerTimeline({
  executions,
  now,
  onSelect,
}: {
  executions: PresenceExecution[]
  now: number
  onSelect?: (id: string) => void
}) {
  if (!executions.length) return null
  const ordered = [...executions].sort((a, b) => a.startedAt - b.startedAt)
  const steps = executionTree(ordered)
  return (
    <section
      aria-label="Run timeline"
      data-testid="agent-workers"
      data-layout="timeline"
    >
      <h4 className={cn(SECTION_LABEL, 'mb-3')}>Run timeline</h4>
      <ol data-testid="worker-timeline">
        {steps.map(({ execution, depth }, index) => {
          const last = index === steps.length - 1
          return (
            <li
              key={execution.id}
              data-depth={depth}
              data-state={execution.state}
              className={cn(
                'relative min-w-0 pl-6',
                isFinished(execution) && 'live-delivery-settle',
                last ? 'pb-0' : 'pb-4'
              )}
            >
              {last ? null : (
                <span
                  aria-hidden
                  className="bg-line absolute top-[22px] -bottom-2.5 left-1.5 w-px"
                />
              )}
              <span
                aria-hidden
                className="absolute top-2.5 left-0 inline-flex size-3"
              >
                {execution.live ? (
                  <span className="live-delivery-ping" />
                ) : null}
                <span
                  className={cn(
                    'ring-card relative size-3 rounded-full ring-2 transition-colors duration-300 motion-reduce:transition-none',
                    STEP_DOT[execution.state]
                  )}
                />
              </span>
              <WorkerRow
                as="div"
                execution={execution}
                depth={depth}
                now={now}
                onSelect={onSelect}
                rail={false}
                className="pt-1"
              />
            </li>
          )
        })}
      </ol>
    </section>
  )
}

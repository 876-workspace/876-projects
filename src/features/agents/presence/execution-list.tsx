'use client'

import { useId, useState } from 'react'
import { ChevronDown } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import {
  formatDuration,
  formatRelativeTime,
} from '@/features/agents/polling/relative-time'
import { AgentRow, CurrentTaskLine } from './agent-row'
import { LiveTodos } from './live-todos'
import { TaskProgress } from './task-blocks'
import type { PresenceExecution, PresenceState } from './types'

export const STATE_LABELS: Record<PresenceState, string> = {
  live: 'Live',
  quiet: 'Quiet',
  lost: 'Telemetry lost',
  ended: 'Ended',
}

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
      className="text-fg-muted hover:text-fg focus-visible:outline-info shrink-0 rounded px-2 py-1 text-xs underline focus-visible:outline-2"
      aria-label={`Open ${execution.role ?? 'agent'} session`}
    >
      Details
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

/** One live worker: identity, current task, mini progress, expandable todos. */
function WorkerRow({
  execution,
  depth,
  now,
  onSelect,
}: {
  execution: PresenceExecution
  depth: number
  now: number
  onSelect?: (id: string) => void
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const expandable = execution.todos.length > 0
  return (
    <li
      data-depth={depth}
      style={{ marginInlineStart: Math.min(depth, 2) * 12 }}
      className="border-line bg-surface rounded-xl border p-3"
    >
      <AgentRow
        execution={execution}
        now={now}
        size="sm"
        trailing={
          <div className="flex shrink-0 items-center gap-1">
            {execution.live ? null : (
              <span className="text-warn text-xs">
                {STATE_LABELS[execution.state]}
              </span>
            )}
            <DetailsLink execution={execution} onSelect={onSelect} />
            {expandable ? (
              <button
                type="button"
                aria-expanded={open}
                aria-controls={id}
                aria-label={`${open ? 'Hide' : 'Show'} todos for ${execution.title}`}
                onClick={() => setOpen(!open)}
                className="text-fg-muted hover:text-fg focus-visible:outline-info rounded p-1 focus-visible:outline-2"
              >
                <Chevron open={open} />
              </button>
            ) : null}
          </div>
        }
      />
      <div className="mt-2.5 space-y-2">
        <CurrentTaskLine
          text={
            execution.currentTask === execution.title
              ? null
              : execution.currentTask
          }
          live={execution.live}
        />
        <TaskProgress
          counts={execution.taskCounts}
          label={`${execution.title} tasks`}
        />
      </div>
      {expandable ? (
        <Collapse open={open} id={id}>
          <div className="pt-3">
            <LiveTodos todos={execution.todos} />
          </div>
        </Collapse>
      ) : null}
    </li>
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
    <section aria-label="Current">
      <h4 className="text-fg-muted mb-2 text-xs font-medium">Current</h4>
      <ol className="space-y-2">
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

function FinishedRow({
  execution,
  now,
  onSelect,
}: {
  execution: PresenceExecution
  now: number
  onSelect?: (id: string) => void
}) {
  const finished =
    execution.finishedAt != null
      ? ` · finished ${formatRelativeTime(execution.finishedAt, now)}`
      : ''
  const duration = formatDuration(
    Math.max(0, (execution.finishedAt ?? now) - execution.startedAt)
  )
  return (
    <li className="border-line flex min-w-0 items-center gap-2 border-b py-2 text-xs last:border-0">
      <span
        className="text-fg-muted min-w-0 flex-1 truncate"
        title={`${execution.title}${finished}`}
      >
        <span className="text-fg">{execution.title}</span>
        {execution.modelName ? ` · ${execution.modelName}` : ''}
        {finished} · {duration}
      </span>
      <DetailsLink execution={execution} onSelect={onSelect} />
    </li>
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
        className="text-fg-muted hover:text-fg focus-visible:outline-info flex min-h-8 items-center gap-1 rounded text-xs font-medium focus-visible:outline-2"
      >
        Earlier · {finished.length} finished
        <Chevron open={open} />
      </button>
      <Collapse open={open} id={id}>
        <ol className="pt-1">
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

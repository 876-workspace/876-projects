'use client'

import { useId, useState } from 'react'
import { ChevronDown } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import {
  formatDuration,
  formatRelativeTime,
} from '@/features/agents/polling/relative-time'
import { AgentRow } from './agent-row'
import type { PresenceExecution, PresenceState } from './types'

export const STATE_LABELS: Record<PresenceState, string> = {
  live: 'Live',
  quiet: 'Quiet',
  lost: 'Telemetry lost',
  ended: 'Ended',
}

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

const isTerminal = (execution: PresenceExecution) => execution.state === 'ended'

function DetailsLink({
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
      className="text-fg-muted flex min-h-11 shrink-0 items-center px-2 underline"
      aria-label={`Open ${execution.role ?? 'agent'} session`}
    >
      Details
    </button>
  )
}

function CurrentAttemptRow({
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
  return (
    <li
      data-depth={depth}
      style={{ marginInlineStart: Math.min(depth, 2) * 8 }}
    >
      <div className="border-line border-b py-2 last:border-0">
        <div className="flex min-h-11 min-w-0 items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <AgentRow execution={execution} now={now} />
            <span className="text-fg-muted">
              {STATE_LABELS[execution.state]} ·{' '}
              {formatDuration(Math.max(0, now - execution.startedAt))}
            </span>
            {!execution.live ? (
              <p className="text-warn mt-1 text-xs">
                {STATE_LABELS[execution.state]} · last seen{' '}
                {formatRelativeTime(execution.lastActivityAt, now)}
              </p>
            ) : null}
          </div>
          <DetailsLink execution={execution} onSelect={onSelect} />
        </div>
      </div>
    </li>
  )
}

function PreviousAttemptRow({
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
  const title = [
    execution.modelName,
    execution.harnessName,
    execution.role
      ? `${execution.role[0]?.toLocaleUpperCase()}${execution.role.slice(1)}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const label = `${title} — Ended${finished}`
  return (
    <li>
      <div className="border-line border-b py-2 last:border-0">
        <div className="flex min-h-11 min-w-0 items-center justify-between gap-2 text-xs">
          <span
            className="text-fg-muted min-w-0 truncate"
            title={label}
            aria-label={label}
          >
            {label}
          </span>
          <DetailsLink execution={execution} onSelect={onSelect} />
        </div>
      </div>
    </li>
  )
}

export function ExecutionList({
  executions,
  now,
  onSelect,
}: {
  executions: PresenceExecution[]
  now: number
  onSelect?: (id: string) => void
}) {
  const id = useId()
  const [showPrevious, setShowPrevious] = useState(false)
  const current = executions.filter((execution) => !isTerminal(execution))
  const previous = executions
    .filter(isTerminal)
    .sort(
      (a, b) =>
        (b.finishedAt ?? -1) - (a.finishedAt ?? -1) || a.id.localeCompare(b.id)
    )
  if (!current.length && !previous.length) return null
  return (
    <>
      {current.length ? (
        <section aria-label="Current attempt">
          <h4 className="text-fg mb-2 text-sm font-medium">Current</h4>
          <ol>
            {executionTree(current).map(({ execution, depth }) => (
              <CurrentAttemptRow
                key={execution.id}
                execution={execution}
                depth={depth}
                now={now}
                onSelect={onSelect}
              />
            ))}
          </ol>
        </section>
      ) : null}
      {previous.length ? (
        <section aria-label="Previous attempts">
          <button
            type="button"
            onClick={() => setShowPrevious((show) => !show)}
            aria-expanded={showPrevious}
            aria-controls={showPrevious ? id : undefined}
            aria-label={`${showPrevious ? 'Hide' : 'Show'} previous attempts (${previous.length})`}
            className="focus-visible:outline-info mb-2 flex min-h-11 items-center gap-1 rounded focus-visible:outline-2"
          >
            <span className="text-fg text-sm font-medium">
              Previous attempts ({previous.length})
            </span>
            <ChevronDown
              className={cn(
                'text-fg-muted size-4 transition-transform motion-reduce:transition-none',
                showPrevious && 'rotate-180'
              )}
            />
          </button>
          {showPrevious ? (
            <ol id={id}>
              {previous.map((execution) => (
                <PreviousAttemptRow
                  key={execution.id}
                  execution={execution}
                  now={now}
                  onSelect={onSelect}
                />
              ))}
            </ol>
          ) : null}
        </section>
      ) : null}
    </>
  )
}

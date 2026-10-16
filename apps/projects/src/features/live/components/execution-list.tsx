'use client'

import type { ActiveExecutionSummary } from '@876/projects/contracts'
import Link from 'next/link'
import { useId, useState } from 'react'
import { ChevronDown } from '@876/ui/icons'
import { cn } from '@876/core/utils'
import { resolveExecutionAttribution } from '@/features/delivery/lib/execution-attribution'
import { ExecutionIdentity } from './execution-identity'
import { formatDuration, formatRelativeTime } from '../relative-time'
import { displayStateLabel } from '../display-state'
import { isExecutionLive } from '../execution-liveness'

export function executionTree(executions: ActiveExecutionSummary[]) {
  const byId = new Map(executions.map((execution) => [execution.id, execution]))
  const seen = new Set<string>()
  const rows: { execution: ActiveExecutionSummary; depth: number }[] = []
  function visit(execution: ActiveExecutionSummary, depth: number) {
    if (seen.has(execution.id)) return
    seen.add(execution.id)
    rows.push({ execution, depth })
    for (const child of executions)
      if (child.parentExecutionId === execution.id) visit(child, depth + 1)
  }
  for (const execution of executions)
    if (!execution.parentExecutionId || !byId.has(execution.parentExecutionId))
      visit(execution, 0)
  for (const execution of executions) visit(execution, 0)
  return rows
}

const CURRENT_STATUSES = new Set(['queued', 'running'])

/** Finished work is history even when its status update is still in flight. */
export function isTerminalExecution(
  execution: ActiveExecutionSummary
): boolean {
  return execution.finishedAt != null || !CURRENT_STATUSES.has(execution.status)
}

const STATUS_LABELS: Record<string, string> = {
  queued: 'Queued',
  running: 'Running',
  completed: 'Completed',
  failed: 'Failed',
  canceled: 'Canceled',
  'quota-exhausted': 'Usage exhausted',
  killed: 'Killed',
}

/**
 * Status text from the server-computed display state. Without one, the
 * record's own status — never an inferred exit or fabricated reason.
 */
export function executionStatusLabel(
  execution: ActiveExecutionSummary
): string {
  if (execution.displayState)
    return displayStateLabel(execution.displayState.state)
  return STATUS_LABELS[execution.status] ?? execution.status
}

function capitalizeRole(role: string): string {
  const words = role.replace(/-/g, ' ')
  return `${words[0]?.toLocaleUpperCase()}${words.slice(1)}`
}

function DetailsLink({ execution }: { execution: ActiveExecutionSummary }) {
  return (
    <Link
      href={`/delivery/executions/${execution.id}`}
      className="text-fg-muted flex min-h-11 shrink-0 items-center px-2 underline"
      aria-label={`Open ${execution.role} execution`}
    >
      Details
    </Link>
  )
}

function CurrentAttemptRow({
  execution,
  depth,
  now,
}: {
  execution: ActiveExecutionSummary
  depth: number
  now: number
}) {
  return (
    <li
      data-depth={depth}
      style={{ marginInlineStart: Math.min(depth, 2) * 8 }}
    >
      <div className="border-line border-b py-2 last:border-0">
        <div className="flex min-h-11 min-w-0 items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <ExecutionIdentity execution={execution} now={now} />
            <span className="text-fg-muted">
              {executionStatusLabel(execution)}
              {execution.startedAt
                ? ` · ${formatDuration(Math.max(0, (execution.finishedAt ?? now) - execution.startedAt))}`
                : ''}
            </span>
            {execution.status === 'running' &&
            !isExecutionLive(execution, now) ? (
              <p className="text-warn mt-1 text-xs">
                {execution.displayState
                  ? displayStateLabel(execution.displayState.state)
                  : 'No signal'}
                {execution.leaseObservedAt != null
                  ? ` · last seen ${formatRelativeTime(execution.leaseObservedAt, now)}`
                  : ''}
              </p>
            ) : null}
          </div>
          <DetailsLink execution={execution} />
        </div>
      </div>
    </li>
  )
}

function PreviousAttemptRow({
  execution,
  now,
}: {
  execution: ActiveExecutionSummary
  now: number
}) {
  const attribution = resolveExecutionAttribution(execution)
  const finished =
    execution.finishedAt != null
      ? ` · finished ${formatRelativeTime(execution.finishedAt, now)}`
      : ''
  const title = `${attribution.model.name} · ${attribution.harness.name} · ${capitalizeRole(execution.role)} — ${executionStatusLabel(execution)}${finished}`
  return (
    <li>
      <div className="border-line border-b py-2 last:border-0">
        <div className="flex min-h-11 min-w-0 items-center justify-between gap-2 text-xs">
          <span
            className="text-fg-muted min-w-0 truncate"
            title={title}
            aria-label={title}
          >
            {title}
          </span>
          <DetailsLink execution={execution} />
        </div>
      </div>
    </li>
  )
}

export function ExecutionList({
  executions,
  now,
}: {
  executions: ActiveExecutionSummary[]
  now: number
}) {
  const id = useId()
  const [showPrevious, setShowPrevious] = useState(false)
  const current = executions.filter(
    (execution) => !isTerminalExecution(execution)
  )
  const previous = executions
    .filter((execution) => isTerminalExecution(execution))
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
                />
              ))}
            </ol>
          ) : null}
        </section>
      ) : null}
    </>
  )
}

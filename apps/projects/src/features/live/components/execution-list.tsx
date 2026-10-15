import type { ActiveExecutionSummary } from '@876/projects/contracts'
import Link from 'next/link'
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

export function ExecutionList({
  executions,
  now,
}: {
  executions: ActiveExecutionSummary[]
  now: number
}) {
  if (!executions.length) return null
  return (
    <section>
      <h4 className="text-fg mb-2 text-sm font-medium">Executions</h4>
      <ol>
        {executionTree(executions).map(({ execution, depth }) => (
          <li
            key={execution.id}
            data-depth={depth}
            style={{ marginInlineStart: Math.min(depth, 2) * 8 }}
          >
            <div className="border-line border-b py-2 last:border-0">
              <div className="flex min-h-11 min-w-0 items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <ExecutionIdentity execution={execution} now={now} />
                  <span className="text-fg-muted">
                    {execution.status}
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
                <Link
                  href={`/delivery/executions/${execution.id}`}
                  className="text-fg-muted flex min-h-11 shrink-0 items-center px-2 underline"
                  aria-label={`Open ${execution.role} execution`}
                >
                  Details
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

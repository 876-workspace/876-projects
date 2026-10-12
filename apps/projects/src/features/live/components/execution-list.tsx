import type { ActiveExecutionSummary } from '@876/projects/contracts'
import { ExecutionIdentity } from './execution-identity'
import { formatDuration } from '../relative-time'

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
            style={{ marginInlineStart: Math.min(depth, 4) * 12 }}
          >
            <details className="border-line border-b py-2 last:border-0">
              <summary className="min-h-11 cursor-pointer text-xs">
                <ExecutionIdentity execution={execution} />
                <span className="text-fg-muted">
                  {execution.status}, {execution.presence?.state ?? 'offline'}
                  {execution.startedAt
                    ? `, ${execution.finishedAt ? 'ran' : execution.presence?.state === 'live' ? 'live' : 'open'} for ${formatDuration((execution.finishedAt ?? now) - execution.startedAt)}`
                    : ''}
                </span>
              </summary>
              <ExecutionIdentity execution={execution} detailed />
            </details>
          </li>
        ))}
      </ol>
    </section>
  )
}

import Link from 'next/link'
import type { Execution, RunTask } from '@876/projects/contracts'
import { resolveExecutionAttribution } from '@/features/delivery/lib/execution-attribution'

const ACTIVE = new Set(['running', 'pending', 'queued', 'started'])

export function IssueAgentWorkSummary({
  executions,
  tasks,
}: {
  executions: readonly Execution[]
  tasks: readonly RunTask[]
}) {
  const ordered = [...executions].sort((a, b) =>
    Number(ACTIVE.has(b.status)) - Number(ACTIVE.has(a.status)) ||
    b.updatedAt - a.updatedAt
  )
  if (!ordered.length) return null

  return <div className="mt-3 space-y-2" aria-label="Agent work">
    {ordered.slice(0, 5).map((execution) => {
      const identity = resolveExecutionAttribution(execution)
      const assigned = tasks.filter((task) => task.assignedExecutionId === execution.id)
      const progress = assigned.length
        ? assigned
        : tasks.filter((task) => task.assignedExecutionId === null)
      const done = progress.filter((task) => task.status === 'completed').length
      const current = progress.find((task) => task.status === 'in-progress')
      return <div key={execution.id} className="text-caption border-line rounded-md border px-3 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-fg font-medium">{identity.model.name} · {identity.harness.name} · {execution.role}</span>
          <Link href={`/agents?session=${encodeURIComponent(execution.id)}`} className="text-info hover:underline">View in Agents</Link>
        </div>
        <p className="text-fg-muted mt-1">
          {progress.length ? `${done} of ${progress.length} todos` : 'No todos reported'}
          {current ? ` · ${current.title}` : ''}
          {' · Updated '}{new Date(execution.updatedAt * 1000).toLocaleString()}
        </p>
      </div>
    })}
  </div>
}

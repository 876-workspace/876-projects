import 'server-only'

import Link from 'next/link'
import type {
  ExecutionTimelineContract,
  ObserverStatusContract,
  TaskRollupContract,
} from '@876/projects/contracts'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { RuntimeTaskRollups } from './runtime-task-rollups'
import { RuntimeTimeline } from './runtime-timeline'
import { RuntimeAnalytics } from './runtime-analytics'

type ExecutionSummary = {
  id: string
  role: string
  status: string
  modelKey: string | null
  rawModelIdentifier: string | null
  modelProviderKey: string | null
  harnessKey: string | null
  routeKey: string | null
  rawReasoningEffort?: string | null
}

function pickExecution(
  executions: ExecutionSummary[],
  requested: string | undefined
): ExecutionSummary | null {
  if (executions.length === 0) return null
  if (requested) {
    const match = executions.find((execution) => execution.id === requested)
    if (match) return match
  }
  const running = executions.find((execution) => execution.status === 'running')
  return running ?? executions[0]!
}

export async function RunRuntimeData({
  orgId,
  runId,
  runSectionQuery,
}: {
  orgId: string
  runId: string
  runSectionQuery: { runtimeExecution?: string }
}) {
  const executionsResult = await projects.delivery.executions.list(orgId, runId)
  if (executionsResult.error)
    return (
      <ProjectsNotice
        title="Runtime telemetry could not be loaded"
        description={executionsResult.error.message}
      />
    )
  const executions = (executionsResult.data?.data ?? []) as ExecutionSummary[]
  const selected = pickExecution(executions, runSectionQuery.runtimeExecution)
  if (!selected)
    return (
      <ProjectsNotice
        title="No executions yet"
        description="Runtime telemetry appears here once an execution starts."
      />
    )

  const [timelineResult, rollupsResult, observerResults] = await Promise.all([
    projects.runtime.timeline(orgId, selected.id, { limit: 1000 }),
    projects.runtime.taskRollups(orgId, runId),
    Promise.all(
      executions.map((execution) =>
        projects.runtime.observer(orgId, execution.id)
      )
    ),
  ])
  if (timelineResult.error)
    return (
      <ProjectsNotice
        title="Timeline could not be loaded"
        description={timelineResult.error.message}
      />
    )
  const timeline = timelineResult.data as ExecutionTimelineContract
  const rollups = (
    rollupsResult.error ? [] : (rollupsResult.data as TaskRollupContract[])
  ).slice()
  const observers = new Map(
    executions.map((execution, index) => [
      execution.id,
      observerResults[index]?.error
        ? null
        : (observerResults[index]?.data as ObserverStatusContract | null),
    ])
  )

  return (
    <div className="flex flex-col gap-6">
      <RuntimeExecutionStrip
        runId={runId}
        executions={executions}
        selectedId={selected.id}
        observers={observers}
      />
      <RuntimeTimeline key={selected.id} timeline={timeline} />
      <RuntimeTaskRollups rollups={rollups} />
      <RuntimeAnalytics timeline={timeline} />
    </div>
  )
}

function healthTone(health: string | null | undefined): string {
  switch (health) {
    case 'healthy':
      return 'bg-good-soft text-fg'
    case 'blind':
    case 'degraded':
      return 'bg-warn-soft text-fg'
    case 'lost':
      return 'bg-bad-soft text-fg'
    default:
      return 'bg-surface-2 text-fg-muted'
  }
}

function RuntimeExecutionStrip({
  runId,
  executions,
  selectedId,
  observers,
}: {
  runId: string
  executions: ExecutionSummary[]
  selectedId: string
  observers: Map<string, ObserverStatusContract | null>
}) {
  return (
    <nav aria-label="Executions" className="flex flex-col gap-2">
      {executions.map((execution) => {
        const status = observers.get(execution.id)
        const health = status?.observer?.health ?? null
        const coverage = status?.projection?.coverage?.ratio ?? null
        const active = execution.id === selectedId
        return (
          <Link
            key={execution.id}
            href={`/delivery/runs/${runId}?section=runtime&runtimeExecution=${execution.id}`}
            aria-current={active ? 'true' : undefined}
            className={
              active
                ? 'border-line bg-surface rounded-xl border p-3'
                : 'border-line rounded-xl border border-dashed p-3 hover:underline'
            }
          >
            <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
              <span className="text-fg font-medium">
                {execution.rawModelIdentifier ??
                  execution.modelKey ??
                  'Unknown model'}
              </span>
              <span className="text-fg-muted text-xs">
                {execution.harnessKey ?? 'unknown harness'} · {execution.role} ·{' '}
                {execution.status}
              </span>
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${healthTone(health)}`}
              >
                {health ?? 'unobserved'}
              </span>
              {coverage !== null ? (
                <span className="text-fg-muted text-xs">
                  coverage {Math.round(coverage * 100)}%
                </span>
              ) : null}
            </span>
            {status?.projection?.currentActivity ? (
              <span className="text-fg-muted mt-1 block truncate text-xs">
                {status.projection.currentActivity}
              </span>
            ) : null}
          </Link>
        )
      })}
    </nav>
  )
}

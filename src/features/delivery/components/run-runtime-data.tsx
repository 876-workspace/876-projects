import 'server-only'

import Link from 'next/link'
import type {
  ExecutionTimelineContract,
  TaskRollupContract,
} from '@876/projects/contracts'
import { projects } from '@/lib/clients/projects'
import { ModelName } from '@/ai/catalog/model-name'
import { RuntimeTaskRollups } from './runtime-task-rollups.js'
import { RuntimeTimeline } from './runtime-timeline.js'
import { RuntimeAnalytics } from './runtime-analytics.js'
import { Callout } from '@/design-system/data/callout'

type ExecutionSummary = {
  id: string
  role: string
  status: string
  modelKey: string | null
  canonicalModelKey?: string | null
  modelName?: string | null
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
      <Callout
        tone="negative"
        role="alert"
        label="Runtime telemetry could not be loaded"
      >
        {executionsResult.error.message}
      </Callout>
    )
  const executions = (executionsResult.data?.data ?? []) as ExecutionSummary[]
  const selected = pickExecution(executions, runSectionQuery.runtimeExecution)
  if (!selected)
    return (
      <Callout tone="negative" role="alert" label="No executions yet">
        Runtime telemetry appears here once an execution starts.
      </Callout>
    )

  const [timelineResult, rollupsResult] = await Promise.all([
    projects.runtime.timeline(orgId, selected.id, { limit: 1000 }),
    projects.runtime.taskRollups(orgId, runId),
  ])
  if (timelineResult.error)
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Timeline could not be loaded"
      >
        {timelineResult.error.message}
      </Callout>
    )
  const timeline = timelineResult.data as ExecutionTimelineContract
  const rollups = (
    rollupsResult.error ? [] : (rollupsResult.data as TaskRollupContract[])
  ).slice()

  return (
    <div className="flex flex-col gap-6">
      <RuntimeExecutionStrip
        runId={runId}
        executions={executions}
        selectedId={selected.id}
      />
      <RuntimeTimeline key={selected.id} timeline={timeline} />
      <RuntimeTaskRollups rollups={rollups} />
      <RuntimeAnalytics timeline={timeline} />
    </div>
  )
}

function RuntimeExecutionStrip({
  runId,
  executions,
  selectedId,
}: {
  runId: string
  executions: ExecutionSummary[]
  selectedId: string
}) {
  return (
    <nav aria-label="Executions" className="flex flex-col gap-2">
      {executions.map((execution) => {
        const active = execution.id === selectedId
        return (
          <div
            key={execution.id}
            aria-current={active ? 'true' : undefined}
            className={
              active
                ? 'border-line bg-card flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3'
                : 'border-line flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed p-3'
            }
          >
            <span className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
              <ModelName
                modelKey={execution.canonicalModelKey ?? execution.modelKey}
                name={execution.modelName}
                rawModelIdentifier={execution.rawModelIdentifier}
                effort={execution.rawReasoningEffort}
                size={14}
                className="text-fg font-medium"
              />
              <span className="text-fg-muted text-xs">
                {execution.harnessKey ?? 'unknown harness'} · {execution.role} ·{' '}
                {execution.status}
              </span>
            </span>
            <Link
              href={`/runs/${runId}?section=runtime&runtimeExecution=${execution.id}`}
              className="text-accent-fg shrink-0 text-xs font-medium underline-offset-4 hover:underline"
            >
              {active ? 'Selected' : 'Inspect'}
            </Link>
          </div>
        )
      })}
    </nav>
  )
}

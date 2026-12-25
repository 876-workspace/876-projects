'use client'

import { runProgressSchema } from '@876/projects/exhibits'
import type { Execution, Run, RunTask } from '@876/projects/contracts'
import { useEffect, useState } from 'react'
import { Badge } from '@/design-system/primitives/badge'
import { deliveryClient } from '@/lib/client/delivery'
import { runLabel } from '@/features/delivery/lib/run-label'
import { Spinner } from '@/components/ui/components/spinner'

type RunProgressState =
  | { state: 'loading' }
  | { state: 'unavailable' }
  | {
      state: 'resolved'
      run: Run
      tasks: RunTask[]
      executions: Execution[]
    }

function runStatusTone(
  status: string
): 'positive' | 'negative' | 'info' | 'neutral' {
  if (status === 'completed') return 'positive'
  if (status === 'failed' || status === 'blocked') return 'negative'
  if (
    status === 'implementing' ||
    status === 'verifying' ||
    status === 'running'
  )
    return 'info'
  return 'neutral'
}

function executionStatusTone(
  status: string
): 'positive' | 'negative' | 'info' | 'neutral' {
  if (status === 'completed') return 'positive'
  if (
    status === 'failed' ||
    status === 'killed' ||
    status === 'quota-exhausted'
  )
    return 'negative'
  if (status === 'running' || status === 'active') return 'info'
  return 'neutral'
}

function taskStatusTone(
  status: string
): 'positive' | 'negative' | 'info' | 'neutral' {
  if (status === 'completed') return 'positive'
  if (status === 'failed' || status === 'blocked') return 'negative'
  if (status === 'in-progress' || status === 'started') return 'info'
  return 'neutral'
}

export default function RunProgressExhibit({ data }: { data: unknown }) {
  const { id: runId, label } = runProgressSchema.parse(data)
  const [record, setRecord] = useState<RunProgressState>({ state: 'loading' })

  useEffect(() => {
    let cancelled = false

    Promise.all([
      deliveryClient.retrieveRun(runId),
      deliveryClient.listTasks(runId),
      deliveryClient.listExecutions(runId),
    ])
      .then(([runRes, tasksRes, execsRes]) => {
        if (cancelled) return
        if (runRes.data && tasksRes.data && execsRes.data) {
          const tasks = Array.isArray(tasksRes.data) ? tasksRes.data : []
          const executions = Array.isArray(execsRes.data) ? execsRes.data : []
          setRecord({
            state: 'resolved',
            run: runRes.data,
            tasks,
            executions,
          })
        } else {
          setRecord({ state: 'unavailable' })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRecord({ state: 'unavailable' })
        }
      })

    return () => {
      cancelled = true
    }
  }, [runId])

  const fallbackUrl = `/delivery/runs/${encodeURIComponent(runId)}`

  if (record.state === 'loading') {
    return (
      <div
        className="ex-run-progress border-line rounded-lg border p-4"
        data-testid="run-progress-loading"
      >
        <div className="flex items-center gap-2">
          <span className="bg-fg-muted/40 size-2 animate-pulse rounded-full" />
          <span className="text-fg-muted text-small">{label}</span>
          <span className="text-caption text-fg-muted ml-auto">
            <Spinner />
          </span>
        </div>
      </div>
    )
  }

  if (record.state === 'unavailable') {
    return (
      <div
        className="ex-run-progress border-line rounded-lg border p-4"
        data-testid="run-progress-unavailable"
        data-state="unavailable"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <a
            href={fallbackUrl}
            className="text-fg text-small focus-visible:outline-info font-medium hover:underline focus-visible:outline-2"
          >
            {label}
          </a>
          <span className="text-caption text-bad font-medium">Unavailable</span>
        </div>
      </div>
    )
  }

  const { run, tasks, executions } = record
  const runUrl = `/delivery/runs/${encodeURIComponent(run.id)}`
  const currentExecution =
    executions.find((e) => e.status === 'running') ?? executions[0]

  return (
    <div
      className="ex-run-progress border-line flex flex-col gap-4 rounded-lg border p-4"
      data-testid="run-progress-resolved"
      data-state="resolved"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            data-tone={runStatusTone(run.status)}
            role="img"
            aria-label={run.status}
            title={run.status}
            className="size-1.5 shrink-0 rounded-full bg-(--tone)"
          />
          <a
            href={runUrl}
            className="text-fg text-body focus-visible:outline-info font-medium hover:underline focus-visible:outline-2"
          >
            {runLabel({ title: run.title, number: run.number })}
          </a>
        </div>
        <Badge variant="dot" tone={runStatusTone(run.status)}>
          <span className="capitalize">{run.status}</span>
        </Badge>
      </div>

      {currentExecution ? (
        <div className="border-line border-t pt-3">
          <span className="text-fg-muted text-caption mb-1 block">
            Current Execution
          </span>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                data-tone={executionStatusTone(currentExecution.status)}
                role="img"
                aria-label={currentExecution.status}
                title={currentExecution.status}
                className="size-1.5 shrink-0 rounded-full bg-(--tone)"
              />
              <a
                href={`/runs/executions/${encodeURIComponent(currentExecution.id)}`}
                className="text-fg text-caption focus-visible:outline-info font-medium hover:underline focus-visible:outline-2"
              >
                Execution {currentExecution.id} ({currentExecution.role})
              </a>
            </div>
            <span className="text-fg-muted text-caption capitalize">
              {currentExecution.status}
            </span>
          </div>
        </div>
      ) : null}

      {tasks.length > 0 ? (
        <div className="border-line border-t pt-3">
          <span className="text-fg-muted text-caption mb-2 block">
            Implementation Tasks
          </span>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {tasks.map((task) => (
              <li
                key={task.id}
                className="border-line text-caption flex items-center justify-between rounded border p-2"
              >
                <div className="flex items-center gap-2">
                  <span
                    data-tone={taskStatusTone(task.status)}
                    role="img"
                    aria-label={task.status}
                    title={task.status}
                    className="size-1.5 shrink-0 rounded-full bg-(--tone)"
                  />
                  <span className="text-fg font-medium">{task.title}</span>
                </div>
                <span className="text-fg-muted text-caption capitalize">
                  {task.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

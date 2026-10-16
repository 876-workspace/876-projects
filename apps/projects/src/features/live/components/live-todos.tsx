'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { RunTaskAttempt } from '@876/projects/contracts'
import type { LiveRunTasks } from '@/types/live-run-tasks'
import { formatCompactRelativeTime } from '../relative-time'
import {
  AlertCircle,
  CheckCircle,
  Loader2Icon,
  Minus,
  XCircle,
} from '@876/ui/icons'
import { cn } from '@876/core/utils'
import { deliveryClient } from '@/lib/client/delivery'

const TODO_STATE = {
  pending: { label: 'Pending', icon: null, tone: 'text-fg-muted' },
  'in-progress': {
    label: 'In progress',
    icon: Loader2Icon,
    tone: 'text-info motion-safe:animate-spin',
  },
  completed: { label: 'Completed', icon: CheckCircle, tone: 'text-good' },
  blocked: { label: 'Blocked', icon: AlertCircle, tone: 'text-warn' },
  failed: { label: 'Failed', icon: XCircle, tone: 'text-bad' },
  canceled: { label: 'Canceled', icon: XCircle, tone: 'text-fg-muted' },
  skipped: { label: 'Skipped', icon: Minus, tone: 'text-fg-muted' },
} satisfies Record<
  RunTaskAttempt['status'],
  { label: string; icon: typeof CheckCircle | null; tone: string }
>

function TaskTitle({ title }: { title: string }) {
  return title.split(/(\b[A-Z][A-Z0-9]{1,11}-\d+\b)/).map((part, index) =>
    /^[A-Z][A-Z0-9]{1,11}-\d+$/.test(part) ? (
      <Link
        key={index}
        href={`/issues/${encodeURIComponent(part)}`}
        className="text-info underline"
      >
        {part}
      </Link>
    ) : (
      <span key={index}>{part}</span>
    )
  )
}

/** Mounted only while expanded; reads the complete, current Run todos. */
export function LiveTodos({
  runId,
  updatedAt,
  now,
}: {
  runId: string
  updatedAt: number | null
  now: number
}) {
  const [result, setResult] = useState<LiveRunTasks | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    void deliveryClient
      .runTasks(runId, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return
        if (next.error) setError(next.error.message)
        else {
          setResult(next.data)
          setError(null)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Could not load todos.')
      })
    return () => controller.abort()
  }, [runId, updatedAt, retry])
  const tasks =
    result?.data.filter((task) => task.runAttempt?.runId === runId) ?? []
  const checklist = result?.checklist
  const lagging =
    checklist?.lastUpdatedAt != null &&
    updatedAt != null &&
    updatedAt - checklist.lastUpdatedAt > 300 &&
    tasks.some((task) => task.runAttempt?.status === 'in-progress')
  return (
    <section aria-label="Todos" className="space-y-2">
      <h4 className="text-fg text-base font-semibold">Todos</h4>
      {checklist ? (
        <p className="text-fg-muted text-xs">
          {checklist.source === 'native'
            ? 'Native checklist sync'
            : checklist.source === 'agent'
              ? 'Agent-maintained checklist'
              : 'Checklist source unavailable'}
          {checklist.lastUpdatedAt != null
            ? ` · updated ${formatCompactRelativeTime(checklist.lastUpdatedAt, now)}`
            : ''}
        </p>
      ) : null}
      {checklist?.syncStatus === 'degraded' ||
      checklist?.source === 'unknown' ? (
        <p role="status" className="text-warn text-xs">
          Checklist sync is unavailable. Recorded progress may be behind.
        </p>
      ) : lagging ? (
        <p role="status" className="text-warn text-xs">
          Work activity is newer than the last checklist update. Recorded
          progress may be behind.
        </p>
      ) : null}
      {error ? (
        <p role="status" className="text-warn text-xs">
          {error}{' '}
          <button
            type="button"
            className="underline"
            onClick={() => setRetry((value) => value + 1)}
          >
            Retry
          </button>
        </p>
      ) : null}
      {!result && !error ? (
        <p className="text-fg-muted text-xs">Loading todos…</p>
      ) : null}
      {result && tasks.length === 0 ? (
        <p className="text-fg-muted text-xs">No todos for this run.</p>
      ) : null}
      <ul className="space-y-3">
        {tasks.map((task) => {
          const status = task.runAttempt!.status
          const completed = status === 'completed'
          const state = TODO_STATE[status]
          const Icon = state.icon
          return (
            <li key={task.id} className="flex items-start gap-2 text-sm">
              <span
                role="img"
                aria-label={state.label}
                title={state.label}
                className={cn(
                  'mt-0.5 inline-flex size-4 shrink-0 items-center justify-center',
                  state.tone
                )}
              >
                {Icon ? (
                  <Icon aria-hidden className="size-4" />
                ) : (
                  <span
                    aria-hidden
                    className="border-line size-3.5 rounded-[3px] border"
                  />
                )}
              </span>
              <span className="min-w-0 flex-1 break-words">
                <span className={cn(completed && 'text-fg-muted line-through')}>
                  <TaskTitle title={task.title} />
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

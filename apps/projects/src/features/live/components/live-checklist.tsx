'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { RunTaskList } from '@876/projects/contracts'
import { CheckCircle } from '@876/ui/icons'
import { cn } from '@876/core/utils'
import { deliveryClient } from '@/lib/client/delivery'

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

/** Mounted only while expanded; reads the complete, current Run checklist. */
export function LiveChecklist({
  runId,
  updatedAt,
}: {
  runId: string
  updatedAt: number | null
}) {
  const [result, setResult] = useState<RunTaskList | null>(null)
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
        if (!controller.signal.aborted)
          setError('Could not load the checklist.')
      })
    return () => controller.abort()
  }, [runId, updatedAt, retry])
  const tasks =
    result?.data.filter((task) => task.runAttempt?.runId === runId) ?? []
  return (
    <section aria-label="Checklist" className="space-y-2">
      <h4 className="text-fg text-sm font-medium">Checklist</h4>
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
        <p className="text-fg-muted text-xs">Loading checklist…</p>
      ) : null}
      {result && tasks.length === 0 ? (
        <p className="text-fg-muted text-xs">
          No checklist items for this run.
        </p>
      ) : null}
      <ul className="space-y-2">
        {tasks.map((task) => {
          const status = task.runAttempt!.status
          const completed = status === 'completed'
          return (
            <li key={task.id} className="flex items-start gap-2 text-sm">
              {completed ? (
                <CheckCircle
                  aria-hidden
                  className="text-good mt-0.5 size-4 shrink-0"
                />
              ) : (
                <span
                  aria-hidden
                  className="border-line mt-1 size-3.5 shrink-0 rounded-[3px] border"
                />
              )}
              <span className="min-w-0 flex-1 break-words">
                <span className={cn(completed && 'text-fg-muted line-through')}>
                  <TaskTitle title={task.title} />
                </span>
                <span className="text-fg-muted ml-2 text-xs">
                  {status.replaceAll('-', ' ')}
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

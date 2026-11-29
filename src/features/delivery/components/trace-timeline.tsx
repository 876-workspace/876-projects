'use client'

import { useState, type FormEvent } from 'react'
import type { AgentTraceEventsResponse } from '@876/projects/contracts'

import { deliveryClient } from '@/lib/client/delivery'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsInput } from '@/design-system/primitives/projects-input'

export function TraceTimeline({
  runId,
  traceId,
}: {
  runId: string
  traceId: string
}) {
  const [result, setResult] = useState<AgentTraceEventsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setPending(true)
    setError(null)
    const tool = String(formData.get('tool') ?? '').trim()
    const response = await deliveryClient.traceEvents(runId, traceId, {
      ...(tool ? { tool } : {}),
      failedOnly: formData.get('failedOnly') === 'on',
      limit: 100,
    })
    setPending(false)
    if (response.error || !response.data) {
      setError(response.error?.message ?? 'Trace events could not be loaded.')
      setResult(null)
      return
    }
    setResult(response.data)
  }

  return (
    <details className="w-full">
      <summary className="text-fg text-small cursor-pointer underline underline-offset-4">
        View timeline
      </summary>
      <form onSubmit={load} className="mt-3 flex flex-wrap items-center gap-3">
        <label className="text-fg text-small flex items-center gap-2">
          <span>Tool</span>
          <ProjectsInput
            name="tool"
            maxLength={120}
            placeholder="All tools"
            className="w-44"
          />
        </label>
        <label className="text-fg text-small flex items-center gap-2">
          <input
            name="failedOnly"
            type="checkbox"
            className="accent-primary size-4"
          />
          Failures only
        </label>
        <ProjectsButton type="submit" variant="secondary" disabled={pending}>
          {pending ? 'Loading…' : 'Load events'}
        </ProjectsButton>
      </form>
      {error ? (
        <p role="alert" className="text-bad text-small mt-2">
          {error}
        </p>
      ) : null}
      {result ? (
        <ol className="divide-line mt-3 divide-y" aria-live="polite">
          {result.events.map((event, index) => (
            <li
              key={`${event.at}-${event.event}-${index}`}
              className="text-fg text-small flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
            >
              <time className="text-fg-muted tabular-nums">
                {new Date(event.at * 1000).toLocaleTimeString()}
              </time>
              <span>{event.event.replaceAll('.', ' ')}</span>
              {event.tool ? (
                <span className="font-medium">
                  {event.tool.name}
                  {event.tool.durationMs !== undefined
                    ? ` · ${event.tool.durationMs} ms`
                    : ''}
                </span>
              ) : null}
              <span className="text-fg-muted">
                {event.nativeAgentId ?? event.harness}
              </span>
              {event.event === 'tool.failure' ||
              event.tool?.success === false ? (
                <span className="text-bad">Failed</span>
              ) : event.tool?.success === true ? (
                <span className="text-fg-muted">Succeeded</span>
              ) : null}
            </li>
          ))}
          {result.events.length === 0 ? (
            <li className="text-fg-muted text-small py-3">
              No events match these filters.
            </li>
          ) : null}
        </ol>
      ) : null}
    </details>
  )
}

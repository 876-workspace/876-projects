'use client'

import { useId, useState } from 'react'
import { cn } from '@/lib/utils'
import { FleetBadge } from '@/features/fleet/fleet-badge'
import type { PresenceExecution } from '@/features/agents/presence/types'
import { runtimeActivityView } from './runtime-activity-model'

/**
 * What the agent is doing: its tool, files, tokens and waiting reason. Where
 * the data comes from (provenance, source) is only in the activity tooltip.
 */
export function RuntimeActivity({
  execution,
  now,
  provenance = null,
}: {
  execution: PresenceExecution
  now: number
  /** "Observed: found running on the machine…", shown only as a tooltip. */
  provenance?: string | null
}) {
  const [showFiles, setShowFiles] = useState(false)
  const filesId = useId()
  const view = runtimeActivityView(execution, now)
  if (!view) return null
  if (view.notObservable)
    return (
      <p className="text-fg-muted text-xs" data-testid="runtime-activity">
        <FleetBadge title="No telemetry is available for this harness.">
          Not observable
        </FleetBadge>
        {view.end ? <span className="ms-2">{view.end}</span> : null}
      </p>
    )
  return (
    <div
      data-testid="runtime-activity"
      className="text-fg-muted min-w-0 space-y-1 text-xs"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {view.telemetry ? (
          <FleetBadge tone="warn">{view.telemetry}</FleetBadge>
        ) : null}
        {view.waiting ? (
          <FleetBadge
            tone={view.waiting.label === 'Out of quota' ? 'bad' : 'warn'}
            dot
            title={view.waiting.detail ?? undefined}
          >
            {view.waiting.label}
          </FleetBadge>
        ) : null}
        {view.end ? <FleetBadge>{view.end}</FleetBadge> : null}
        {view.tool ? (
          <span className="min-w-0 truncate" title={view.tool.text}>
            {view.tool.category ? `${view.tool.category} · ` : ''}
            {view.tool.text}
          </span>
        ) : null}
      </div>
      <p className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
        {view.lastActivity ? (
          <span
            data-testid="last-activity"
            data-amber={view.lastActivity.amber}
            title={
              [provenance, view.source ? `Data source: ${view.source}` : null]
                .filter(Boolean)
                .join(' · ') || undefined
            }
            className={cn(view.lastActivity.amber && 'text-warn-fg')}
          >
            Last activity {view.lastActivity.text}
          </span>
        ) : null}
        {view.files ? (
          <button
            type="button"
            aria-expanded={showFiles}
            aria-controls={filesId}
            onClick={() => setShowFiles((value) => !value)}
            className="hover:text-fg focus-visible:outline-info -my-3.5 inline-flex min-h-11 items-center rounded underline-offset-2 hover:underline focus-visible:outline-2"
          >
            Files touched {view.files.count}
          </button>
        ) : null}
        {view.tokens ? <span>{view.tokens}</span> : null}
      </p>
      {view.files ? (
        <ul
          id={filesId}
          hidden={!showFiles}
          className="space-y-0.5 font-mono break-all"
        >
          {view.files.recent.map((path) => (
            <li key={path}>{path}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

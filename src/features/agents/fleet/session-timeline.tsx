'use client'

import { useEffect, useState } from 'react'
import type { ExecutionTimelineContract } from '@876/projects/contracts'
import { RuntimeTimeline } from '@/features/delivery/components/runtime-timeline'
import { deliveryClient } from '@/lib/client/delivery'
import { Spinner } from '@/components/ui/components/spinner'

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; timeline: ExecutionTimelineContract }

/** The run-detail runtime timeline for one session's Execution: turns, tools, model calls, sub-agents. */
export function SessionTimeline({ executionId }: { executionId: string }) {
  const [state, setState] = useState<State>({ kind: 'loading' })
  useEffect(() => {
    let current = true
    deliveryClient
      .runtimeTimeline(executionId)
      .then((result) => {
        if (!current) return
        setState(
          result.error || !result.data
            ? { kind: 'error' }
            : { kind: 'ready', timeline: result.data }
        )
      })
      .catch(() => current && setState({ kind: 'error' }))
    return () => {
      current = false
    }
  }, [executionId])
  return (
    <section aria-label="Runtime timeline" className="space-y-2">
      <h3 className="text-fg-muted text-xs font-medium">Timeline</h3>
      {state.kind === 'loading' ? (
        <p className="text-fg-muted text-sm">
          <Spinner aria-label="Loading timeline" />
        </p>
      ) : state.kind === 'error' ? (
        <p role="status" className="text-fg-muted text-sm">
          The timeline could not be loaded.
        </p>
      ) : (
        <RuntimeTimeline key={executionId} timeline={state.timeline} />
      )}
    </section>
  )
}

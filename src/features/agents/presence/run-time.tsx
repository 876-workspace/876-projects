'use client'

import { formatRunDuration } from './run-duration'
import { useTickingNow } from './use-ticking-now'

/** How long the run has gone on; it counts in seconds during the first hour. */
export function RunTime({
  startedAt,
  endedAt,
  now,
  live,
}: {
  startedAt: number
  /** Null while the run is open. */
  endedAt: number | null
  now: number
  live: boolean
}) {
  const tick = useTickingNow(now, live && endedAt === null)
  const seconds = Math.max(0, (endedAt ?? tick) - startedAt)
  const verb = endedAt === null ? 'Running for' : 'Ran for'
  const text = formatRunDuration(seconds, live && endedAt === null)
  return (
    <span
      suppressHydrationWarning
      data-testid="run-duration"
      className="text-fg-muted tabular-nums"
      title={`${verb} ${text}`}
    >
      <span aria-hidden>· </span>
      <span className="sr-only">{verb} </span>
      {text}
    </span>
  )
}

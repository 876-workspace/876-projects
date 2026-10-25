'use client'

import { useEffect, useRef, useState } from 'react'

import { cn } from '../../../lib/utils.js'
import { Button } from '@/components/ui/components/button'

import { formatElapsedTick } from './duration.js'

export type RunningTimer = {
  /** Server-issued start time, Unix seconds. The display ticks locally. */
  startedAt: number
  contextLabel?: string | null
  note?: string | null
}

export type TimerControlProps = {
  variant: 'sidebar' | 'compact' | 'bar'
  timer: RunningTimer | null
  onStart: () => void
  onStop: () => void
  onDiscard: () => void
  className?: string
}

function useNowTick(running: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [running])
  return now
}

/**
 * Persistent timer surface. The host owns timer state and mutations; this
 * package only displays the server `startedAt` ticking locally. There is no
 * pause control — the time model has no segments.
 *
 * The ticking text is `aria-hidden`; a polite live region announces only
 * start/stop transitions so screen readers are not spammed every second.
 */
export function TimerControl({
  variant,
  timer,
  onStart,
  onStop,
  onDiscard,
  className,
}: TimerControlProps) {
  const running = timer !== null
  const now = useNowTick(running)
  const [announcement, setAnnouncement] = useState(
    running ? 'Timer started' : ''
  )
  const prevRunning = useRef(running)
  useEffect(() => {
    if (running === prevRunning.current) return
    prevRunning.current = running
    setAnnouncement(running ? 'Timer started' : 'Timer stopped')
  }, [running])

  const elapsed = timer ? Math.max(0, now / 1000 - timer.startedAt) : 0
  const tick = formatElapsedTick(elapsed)

  if (!running) {
    return (
      <div className={cn('flex items-center gap-2', className)}>
        <Button type="button" variant="outline" size="sm" onClick={onStart}>
          Start timer
        </Button>
        <span aria-live="polite" className="sr-only">
          {announcement}
        </span>
      </div>
    )
  }

  const label = timer.contextLabel?.trim() ? timer.contextLabel : 'Timer'

  if (variant === 'compact') {
    return (
      <div className={cn('flex items-center gap-1.5', className)}>
        <span
          aria-hidden
          data-testid="timer-running-dot"
          className="bg-info size-2 shrink-0 rounded-full"
        />
        <span aria-hidden className="text-xs font-medium tabular-nums">
          {tick}
        </span>
        <span className="sr-only">Timer running</span>
        <span aria-live="polite" className="sr-only">
          {announcement}
        </span>
      </div>
    )
  }

  return (
    <div
      className={cn(
        variant === 'bar'
          ? 'flex items-center gap-2 px-3 py-2'
          : 'flex flex-col gap-2 border-t px-3 py-3',
        className
      )}
    >
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="truncate text-sm font-medium">{label}</span>
        <span aria-hidden className="text-sm tabular-nums">
          {tick}
        </span>
        <span className="sr-only">Timer running</span>
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onStop}>
          Stop
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onDiscard}>
          Discard
        </Button>
      </div>
      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  )
}

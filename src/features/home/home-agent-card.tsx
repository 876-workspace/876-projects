'use client'

import { useEffect, useRef, useState } from 'react'
import type { AgentSession, LiveOrchestrator } from '@876/projects/contracts'

import { runTree, toPresenceCard } from '@/features/agents/presence/adapter'
import { toLivePresenceCard } from '@/features/agents/presence/live-adapter'
import { LiveScopeCard } from '@/features/agents/presence/live-scope-card'
import { buttonVariants } from '@/design-system/primitives/button'

const FRESH_MS = 60_000

async function readSession(
  id: string,
  signal: AbortSignal
): Promise<AgentSession> {
  const response = await fetch(
    `/api/agent-sessions/${encodeURIComponent(id)}`,
    { signal, cache: 'no-store' }
  )
  if (!response.ok) throw new Error('Session unavailable')
  return (await response.json()).data
}

type Details = { of: string; sessions: AgentSession[]; readAt: number }

/**
 * The sessions of one card, read only while it is open, and again once they
 * are a minute old. `of` is their ids, joined by spaces.
 */
function useCardDetails(of: string, open: boolean) {
  const held = useRef<Details | null>(null)
  const [details, setDetails] = useState<Details | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const read = async () => {
      // A hidden tab reads nothing; the timer asks again.
      if (held.current?.of === of && document.hidden) {
        timer = setTimeout(read, FRESH_MS)
        return
      }
      setFailed(false)
      try {
        const sessions = await Promise.all(
          of.split(' ').map((id) => readSession(id, controller.signal))
        )
        if (controller.signal.aborted) return
        held.current = { of, sessions, readAt: Date.now() }
        setDetails(held.current)
        timer = setTimeout(read, FRESH_MS)
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
    }
    const age =
      held.current?.of === of ? Date.now() - held.current.readAt : FRESH_MS
    if (age >= FRESH_MS) void read()
    else timer = setTimeout(read, FRESH_MS - age)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [of, open, attempt])

  return {
    sessions: details?.of === of ? details.sessions : null,
    failed,
    retry: () => {
      setFailed(false)
      setAttempt((count) => count + 1)
    },
  }
}

/**
 * One Run on Home: closed, it shows level 1 of the live records; open, what
 * `/agents` shows of the same sessions.
 */
export function HomeAgentCard({
  orchestrators,
  now,
  projectName,
  onSelect,
}: {
  /** One group of `groupOrchestratorsByRun`, the lead first. */
  orchestrators: LiveOrchestrator[]
  now: number
  projectName?: string
  onSelect: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const { sessions, failed, retry } = useCardDetails(
    orchestrators
      .map((record) => record.id)
      .sort()
      .join(' '),
    open
  )
  const closed = toLivePresenceCard(orchestrators, now, projectName)
  const model =
    open && sessions
      ? {
          ...toPresenceCard(runTree(sessions, now), now, projectName),
          workerLogos: closed.workerLogos,
        }
      : closed
  return (
    <li className="py-2">
      <LiveScopeCard
        model={model}
        now={now}
        onSelect={onSelect}
        onExpandedChange={setOpen}
        detailsStatus={
          !open ? null : failed ? (
            <div className="text-fg-muted flex flex-wrap items-center gap-2 text-[13px]">
              <p role="alert">Agent details could not be loaded.</p>
              <button
                type="button"
                className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                onClick={retry}
              >
                Retry
              </button>
            </div>
          ) : sessions ? null : (
            <p role="status" className="text-fg-muted text-[13px]">
              Loading details…
            </p>
          )
        }
      />
    </li>
  )
}

'use client'

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { LiveCursorList, LiveOrchestrator } from '@876/projects/contracts'

import { useLiveRecords } from '@/features/agents/live/use-live-records'

/** What the server read about live agents when it drew the page. */
export type AgentsSeed = {
  /** Level 1 of the live records; null when it was not read. */
  orchestrators: LiveCursorList<LiveOrchestrator> | null
  generatedAt: number | null
  status: 'ok' | 'error'
}

type LiveAgents = {
  data: LiveOrchestrator[]
  now: number
  failed: boolean
  authRequired: boolean
}

const LiveContext = createContext<LiveAgents | null>(null)
const SeedContext = createContext<((seed: AgentsSeed) => void) | null>(null)

const EXPAND = ['data.goal']

function Poller({
  seed,
  publish,
}: {
  seed: AgentsSeed
  publish: (live: LiveAgents) => void
}) {
  const { records, now, failed, authRequired } = useLiveRecords({
    scope: 'team',
    expand: EXPAND,
    initial: seed.orchestrators,
    enabled: true,
  })
  useEffect(
    () => publish({ data: records, now, failed, authRequired }),
    [publish, records, now, failed, authRequired]
  )
  return null
}

/**
 * One poll for every tile on the page. It starts when `LiveAgentsSeed` arrives,
 * so no tile waits for another. A poll never redraws the server tiles.
 */
export function LiveAgentsProvider({ children }: { children: ReactNode }) {
  const [seed, setSeed] = useState<AgentsSeed | null>(null)
  const [live, setLive] = useState<LiveAgents | null>(null)
  return (
    <SeedContext value={setSeed}>
      <LiveContext value={live}>
        {seed ? <Poller seed={seed} publish={setLive} /> : null}
        {children}
      </LiveContext>
    </SeedContext>
  )
}

export function LiveAgentsSeed({ seed }: { seed: AgentsSeed }) {
  const publish = useContext(SeedContext)
  useEffect(() => publish?.(seed), [publish, seed])
  return null
}

/** The polled orchestrators, or what the server read until the poll has started. */
export function useLiveAgents(seed: AgentsSeed): LiveAgents {
  const live = useContext(LiveContext)
  const [loadedAt] = useState(() => Math.floor(Date.now() / 1000))
  return (
    live ?? {
      data: seed.orchestrators?.data ?? [],
      now: seed.generatedAt ?? loadedAt,
      failed: seed.status === 'error',
      authRequired: false,
    }
  )
}

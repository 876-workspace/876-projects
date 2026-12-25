'use client'

import { useRouter } from 'next/navigation'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { AgentSession } from '@876/projects/contracts'

import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'

/** What the server read about live agents when it drew the page. */
export type AgentsSeed = {
  sessions: AgentSession[]
  generatedAt: number | null
  status: 'ok' | 'error'
}

type LiveAgents = {
  data: AgentSession[]
  now: number
  failed: boolean
  authRequired: boolean
}

const LiveContext = createContext<LiveAgents | null>(null)
const SeedContext = createContext<((seed: AgentsSeed) => void) | null>(null)

const pollInterval = () => 60_000

function Poller({
  seed,
  publish,
}: {
  seed: AgentsSeed
  publish: (live: LiveAgents) => void
}) {
  const router = useRouter()
  const fetchSnapshot = useCallback(
    async ({
      signal,
    }: LiveSnapshotRequest): Promise<LiveSnapshotResult<AgentSession[]>> => {
      const response = await fetch('/api/agent-sessions?state=live&limit=5', {
        signal,
        cache: 'no-store',
      })
      if (response.status === 401 || response.status === 403)
        return { kind: 'auth', status: response.status }
      if (!response.ok) return { kind: 'error', status: response.status }
      const body = await response.json()
      router.refresh()
      return {
        kind: 'ok',
        data: body.data.sessions,
        etag: null,
        serverNow: Math.floor(Date.now() / 1000),
      }
    },
    [router]
  )
  const { data, now, failed, authRequired } = useLiveSnapshot(
    seed.sessions,
    seed.generatedAt,
    seed.status,
    true,
    fetchSnapshot,
    pollInterval
  )
  useEffect(
    () => publish({ data, now, failed, authRequired }),
    [publish, data, now, failed, authRequired]
  )
  return null
}

/**
 * One poll for every tile on the page. It starts when `LiveAgentsSeed` arrives,
 * so no tile waits for another, and each refresh redraws the server tiles.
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

/** The polled sessions, or what the server read until the poll has started. */
export function useLiveAgents(seed: AgentsSeed): LiveAgents {
  const live = useContext(LiveContext)
  const [loadedAt] = useState(() => Math.floor(Date.now() / 1000))
  return (
    live ?? {
      data: seed.sessions,
      now: seed.generatedAt ?? loadedAt,
      failed: seed.status === 'error',
      authRequired: false,
    }
  )
}

'use client'

import { useCallback, useState } from 'react'
import type { WorkHandoff } from '@876/projects/contracts'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'

/** What the page loaded with; leaving it out turns the group off. */
export type InitialHandoffs = {
  handoffs: WorkHandoff[]
  error: boolean
  /** Whether this person may stop reporting or close a handoff. */
  canManage: boolean
}

const NONE: WorkHandoff[] = []
const handoffInterval = () => 30_000

export function useWorkHandoffs(
  initial: InitialHandoffs | undefined,
  generatedAt: number,
  projectId: string
) {
  const project = projectId.trim()
  const fetchHandoffs = useCallback(
    async ({
      signal,
    }: LiveSnapshotRequest): Promise<LiveSnapshotResult<WorkHandoff[]>> => {
      const query = project
        ? `?${new URLSearchParams({ projectId: project }).toString()}`
        : ''
      const response = await fetch(`/api/work-handoffs${query}`, {
        signal,
        cache: 'no-store',
      })
      if (response.status === 401 || response.status === 403)
        return { kind: 'auth', status: response.status }
      if (!response.ok) return { kind: 'error', status: response.status }
      const body = await response.json()
      return {
        kind: 'ok',
        data: body.data.handoffs,
        etag: null,
        serverNow: Math.floor(Date.now() / 1000),
      }
    },
    [project]
  )
  const live = useLiveSnapshot(
    initial?.handoffs ?? NONE,
    generatedAt,
    initial?.error ? 'error' : 'ok',
    initial !== undefined,
    fetchHandoffs,
    handoffInterval
  )
  // Shows a change at once; the next snapshot replaces it.
  const [changed, setChanged] = useState<{
    over: WorkHandoff[]
    handoff: WorkHandoff
  } | null>(null)
  const { data, retry } = live
  const change = useCallback(
    (handoff: WorkHandoff) => {
      setChanged({ over: data, handoff })
      retry()
    },
    [data, retry]
  )
  return {
    handoffs:
      changed?.over === data
        ? data.map((entry) =>
            entry.id === changed.handoff.id ? changed.handoff : entry
          )
        : data,
    now: live.now,
    failed: initial !== undefined && (live.failed || live.authRequired),
    change,
  }
}

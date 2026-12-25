'use client'

import { useCallback, useState } from 'react'
import type { OutsidePullRequest } from '@876/projects/contracts'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'

/** What the page loaded with; leaving it out turns the rows off. */
export type InitialOutsidePullRequests = {
  pullRequests: OutsidePullRequest[]
  error: boolean
  /** Whether this person may name an agent and Issue by hand. */
  canIdentify: boolean
}

const NONE: OutsidePullRequest[] = []
const outsideInterval = () => 30_000

export function useOutsidePullRequests(
  initial: InitialOutsidePullRequests | undefined,
  generatedAt: number,
  projectId: string
) {
  const project = projectId.trim()
  const fetchPullRequests = useCallback(
    async ({
      signal,
    }: LiveSnapshotRequest): Promise<
      LiveSnapshotResult<OutsidePullRequest[]>
    > => {
      const query = project
        ? `?${new URLSearchParams({ projectId: project }).toString()}`
        : ''
      const response = await fetch(`/api/work-handoffs/outside${query}`, {
        signal,
        cache: 'no-store',
      })
      if (response.status === 401 || response.status === 403)
        return { kind: 'auth', status: response.status }
      if (!response.ok) return { kind: 'error', status: response.status }
      const body = await response.json()
      return {
        kind: 'ok',
        data: body.data.pullRequests,
        etag: null,
        serverNow: Math.floor(Date.now() / 1000),
      }
    },
    [project]
  )
  const live = useLiveSnapshot(
    initial?.pullRequests ?? NONE,
    generatedAt,
    initial?.error ? 'error' : 'ok',
    initial !== undefined,
    fetchPullRequests,
    outsideInterval
  )
  // Shows a change at once; the next snapshot replaces it.
  const [changed, setChanged] = useState<{
    over: OutsidePullRequest[]
    pullRequest: OutsidePullRequest
  } | null>(null)
  const { data, retry } = live
  const change = useCallback(
    (pullRequest: OutsidePullRequest) => {
      setChanged({ over: data, pullRequest })
      retry()
    },
    [data, retry]
  )
  return {
    pullRequests:
      changed?.over === data
        ? data.map((entry) =>
            entry.url === changed.pullRequest.url ? changed.pullRequest : entry
          )
        : data,
    failed: initial !== undefined && (live.failed || live.authRequired),
    change,
  }
}

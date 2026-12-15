'use client'

import { useCallback, useMemo } from 'react'
import type { FleetUsageSummary } from '@876/projects/contracts'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import { FLEET_REFRESH_MS } from '@/features/fleet/fleet-data'
import { useViewerTimeZone } from '@/features/fleet/use-viewer-time-zone'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'

const refreshInterval = () => FLEET_REFRESH_MS

/**
 * The usage summary for the ring and sheet, polled every minute while the tab
 * is visible. `summary` is null until the first answer and for viewers who may
 * not see the fleet, so callers render nothing.
 */
export function useUsageSummary(enabled = true) {
  const timeZone = useViewerTimeZone()
  const fetchSummary = useCallback(
    async ({
      signal,
    }: LiveSnapshotRequest): Promise<
      LiveSnapshotResult<FleetUsageSummary | null>
    > => {
      const query = timeZone ? `?tz=${encodeURIComponent(timeZone)}` : ''
      const response = await fetch(`/api/usage/summary${query}`, {
        signal,
        cache: 'no-store',
      })
      if (response.status === 401 || response.status === 403)
        return { kind: 'auth', status: response.status }
      if (!response.ok) return { kind: 'error', status: response.status }
      const body = (await response.json()) as { data: FleetUsageSummary | null }
      if (!body.data || !Array.isArray(body.data.accounts))
        return { kind: 'error', status: 502 }
      return {
        kind: 'ok',
        data: body.data,
        etag: null,
        serverNow: Math.floor(Date.now() / 1000),
      }
    },
    [timeZone]
  )
  const live = useLiveSnapshot<FleetUsageSummary | null>(
    null,
    null,
    'error',
    enabled,
    fetchSummary,
    refreshInterval
  )
  return useMemo(
    () => ({
      summary: live.authRequired ? null : live.data,
      now: live.now,
      timeZone,
      refresh: live.retry,
      refreshing: live.inFlightSince !== null,
      error: live.failed && !live.authRequired,
      denied: live.authRequired,
      loading:
        live.lastSuccessAt === null && !live.failed && !live.authRequired,
    }),
    [live, timeZone]
  )
}

'use client'

import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { settleUsageSummary } from '@876/projects/contracts'
import { useOnline } from '@/design-system/adaptive/pwa/use-online'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import { FLEET_REFRESH_MS } from '@/features/fleet/fleet-data'
import { useViewerTimeZone } from '@/features/fleet/use-viewer-time-zone'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'
import type {
  StoredUsageSummary,
  UsagePhase,
  UsageSummaryResponse,
  UsageSummaryState,
  UsageViewer,
} from '@/types/usage'
import {
  clearLastUsageSummaries,
  readLastUsageSummary,
  writeLastUsageSummary,
} from './last-usage-summary'

const refreshInterval = () => FLEET_REFRESH_MS
/** A failed read is tried again soon, then every minute like any other. */
const RETRY = { retryDelaysMs: [2_000, 5_000, 10_000, 20_000] }

const epochSeconds = () => Math.floor(Date.now() / 1000)
const neverChanges = () => () => {}
const nothingStored = () => null

/** Reads the device once, so React sees the same snapshot on every render. */
function storedSnapshot(orgId: string | undefined, userId: string | undefined) {
  let stored: StoredUsageSummary | null | undefined
  return () => {
    if (stored === undefined)
      stored =
        orgId && userId
          ? readLastUsageSummary({ orgId, userId }, epochSeconds())
          : null
    return stored
  }
}

/**
 * The usage summary for the ring, sheet and Home tile, polled every minute
 * while the tab is visible. It starts from the viewer's last reading on this
 * device and keeps the last answer through failures, marked `old`. Without a
 * viewer nothing is stored. Key the caller on the viewer: live data belongs
 * to one mount.
 */
export function useUsageSummary(
  viewer: UsageViewer | null,
  enabled = true
): UsageSummaryState {
  const timeZone = useViewerTimeZone()
  const online = useOnline()
  const orgId = viewer?.orgId
  const userId = viewer?.userId
  const snapshot = useMemo(() => storedSnapshot(orgId, userId), [orgId, userId])
  const stored = useSyncExternalStore(neverChanges, snapshot, nothingStored)
  // Stays set through later failures: only a new answer shows usage again.
  const [refused, setRefused] = useState(false)

  const fetchSummary = useCallback(
    async ({
      signal,
    }: LiveSnapshotRequest): Promise<
      LiveSnapshotResult<UsageSummaryResponse | null>
    > => {
      const query = timeZone ? `?tz=${encodeURIComponent(timeZone)}` : ''
      const response = await fetch(`/api/usage/summary${query}`, {
        signal,
        cache: 'no-store',
      })
      if (response.status === 403) {
        clearLastUsageSummaries()
        setRefused(true)
        return { kind: 'auth', status: 403 }
      }
      // An ended session is not a refusal; the app's next page asks to sign in.
      if (!response.ok) return { kind: 'error', status: response.status }
      const body = (await response.json()) as {
        data: UsageSummaryResponse | null
      }
      if (!body.data || !Array.isArray(body.data.accounts))
        return { kind: 'error', status: 502 }
      const serverNow = epochSeconds()
      if (!signal.aborted) {
        setRefused(false)
        if (orgId && userId)
          writeLastUsageSummary({ orgId, userId }, body.data, serverNow)
      }
      return { kind: 'ok', data: body.data, etag: null, serverNow }
    },
    [timeZone, orgId, userId]
  )
  const live = useLiveSnapshot<UsageSummaryResponse | null>(
    null,
    null,
    'error',
    enabled,
    fetchSummary,
    refreshInterval,
    RETRY
  )

  const refreshFailed = live.failures > 0
  const received = refused ? null : (live.data ?? stored?.summary ?? null)
  const summary = useMemo(
    () => (received ? settleUsageSummary(received, live.now) : null),
    [received, live.now]
  )
  const phase: UsagePhase = refused
    ? 'denied'
    : summary
      ? 'ready'
      : refreshFailed
        ? 'failed'
        : 'loading'
  const receivedAt = live.data ? live.lastSuccessAt : (stored?.savedAt ?? null)
  return {
    summary,
    phase,
    old: summary !== null && (live.data === null || refreshFailed),
    refreshFailed,
    receivedAt: summary ? receivedAt : null,
    offline: !online,
    refreshing: live.inFlightSince !== null,
    refresh: live.retry,
    now: live.now,
    timeZone,
  }
}

'use client'

import { useCallback, useState } from 'react'
import type { ActiveDeliveryScope } from '@876/projects/contracts'
import type { LiveSnapshotRequest } from '@/types/live-delivery-client'
import { fetchLiveScopes } from '@/lib/client/live-snapshot'
import { useLiveSnapshot } from './use-live-snapshot'

export function livePollInterval(scopes: ActiveDeliveryScope[]) {
  if (
    scopes.some((scope) =>
      ['live', 'verifying'].includes(scope.lifecycle?.state ?? '')
    )
  )
    return 5_000
  if (
    scopes.some((scope) =>
      ['handoff', 'waiting', 'blocked', 'paused'].includes(
        scope.lifecycle?.state ?? ''
      )
    )
  )
    return 15_000
  return 30_000
}

export function useLiveDelivery(
  initialScopes: ActiveDeliveryScope[],
  generatedAt: number | null,
  enabled = true,
  includeAttention = false,
  initialStatus: 'ok' | 'error' = 'ok'
) {
  const fetchSnapshot = useCallback(
    async (request: LiveSnapshotRequest) => {
      const result = await fetchLiveScopes(includeAttention, request)
      return result.kind === 'ok'
        ? { ...result, data: result.data.data }
        : result
    },
    [includeAttention]
  )
  const live = useLiveSnapshot(
    initialScopes,
    generatedAt,
    initialStatus,
    enabled,
    fetchSnapshot,
    livePollInterval
  )
  const [change, setChange] = useState({
    data: initialScopes,
    announcement: '',
  })
  if (change.data !== live.data) {
    const changed = live.data.filter((scope) => {
      const old = change.data.find(
        (item) =>
          item.scope.kind === scope.scope.kind &&
          item.scope.id === scope.scope.id
      )
      return (
        !old ||
        (old.lifecycle?.state !== scope.lifecycle?.state &&
          ['completed-recently', 'failed-recently'].includes(
            scope.lifecycle?.state ?? ''
          ))
      )
    })
    setChange({
      data: live.data,
      announcement: changed.length
        ? changed
            .slice(0, 3)
            .map(
              (scope) =>
                `${scope.scope.title}: ${scope.lifecycle?.state === 'completed-recently' ? 'completed' : scope.lifecycle?.state === 'failed-recently' ? 'failed' : 'delivery started'}`
            )
            .join('. ')
        : change.announcement,
    })
  }
  return { ...live, scopes: live.data, announcement: change.announcement }
}

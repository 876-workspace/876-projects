'use client'

import { useMemo } from 'react'
import type { ActiveDeliveryWorkList } from '@876/projects/contracts'
import type { LiveSnapshotRequest } from '@/types/live-delivery-client'
import { fetchLegacyLiveWork } from '@/lib/client/live-snapshot'
import { useLiveSnapshot } from '@/features/live/hooks/use-live-snapshot'
import { isLiveHomeWork } from './live-presence'

function interval(data: ActiveDeliveryWorkList) {
  return data.data.length ? 5_000 : 25_000
}
async function fetchSnapshot(request: LiveSnapshotRequest) {
  const result = await fetchLegacyLiveWork(request)
  return result.kind === 'ok'
    ? {
        ...result,
        data: {
          ...result.data,
          data: result.data.data.filter((item) =>
            isLiveHomeWork(item, result.serverNow)
          ),
        },
      }
    : result
}

// Delete this adapter after the scope feature rollout; lifecycle belongs to Live.
export function useLegacyLiveDelivery(
  initialData: ActiveDeliveryWorkList | null,
  generatedAt: number | null,
  initialStatus: 'ok' | 'error',
  enabled: boolean
) {
  const seed = useMemo<ActiveDeliveryWorkList>(
    () => ({
      object: 'list',
      has_more: initialData?.has_more ?? false,
      total_count: initialData?.total_count ?? null,
      url: '/delivery/active',
      data:
        generatedAt === null
          ? []
          : (initialData?.data ?? []).filter((item) =>
              isLiveHomeWork(item, generatedAt)
            ),
    }),
    [initialData, generatedAt]
  )
  return useLiveSnapshot(
    seed,
    generatedAt,
    initialStatus,
    enabled,
    fetchSnapshot,
    interval
  )
}

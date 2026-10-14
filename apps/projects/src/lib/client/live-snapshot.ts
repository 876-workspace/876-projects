import { z } from 'zod'
import {
  activeDeliveryScopeListSchema,
  activeDeliveryWorkListSchema,
} from '@876/projects/contracts'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/live-delivery-client'

async function fetchSnapshot<T>(
  url: string,
  schema: z.ZodType<T>,
  { signal, hard, etag }: LiveSnapshotRequest
): Promise<LiveSnapshotResult<T>> {
  const response = await fetch(url, {
    signal,
    cache: hard ? 'no-store' : 'default',
    headers: !hard && etag ? { 'if-none-match': etag } : undefined,
  })
  if (signal.aborted) return { kind: 'error' }
  if (
    response.status === 401 ||
    response.status === 403 ||
    (response.ok && response.headers.get('content-type')?.includes('text/html'))
  )
    return { kind: 'auth', status: response.status }
  const headerTime = Number(response.headers.get('x-server-time'))
  if (response.status === 304) {
    if (!Number.isFinite(headerTime) || headerTime <= 0)
      return { kind: 'error', status: 304, cause: 'invalid-response' }
    return {
      kind: 'not-modified',
      etag: response.headers.get('etag'),
      serverNow: headerTime,
    }
  }
  if (!response.ok)
    return { kind: 'error', status: response.status, cause: 'server' }
  let body: unknown
  try {
    body = await response.json()
  } catch {
    return { kind: 'error', status: response.status, cause: 'invalid-response' }
  }
  if (signal.aborted) return { kind: 'error' }
  const parsed = z
    .object({
      data: schema,
      meta: z.object({ generatedAt: z.number().positive() }).optional(),
    })
    .safeParse(body)
  if (!parsed.success)
    return { kind: 'error', status: response.status, cause: 'invalid-response' }
  const projection = parsed.data.data
  const generatedAt =
    typeof projection === 'object' &&
    projection !== null &&
    'generatedAt' in projection
      ? projection.generatedAt
      : undefined
  const serverNow =
    parsed.data.meta?.generatedAt ??
    (typeof generatedAt === 'number' ? generatedAt : headerTime)
  if (!Number.isFinite(serverNow) || serverNow <= 0)
    return { kind: 'error', status: response.status, cause: 'invalid-response' }
  return {
    kind: 'ok',
    data: projection,
    etag: response.headers.get('etag'),
    serverNow,
  }
}

export function fetchLiveScopes(
  includeAttention: boolean,
  request: LiveSnapshotRequest
) {
  return fetchSnapshot(
    `/api/delivery/active-scopes?limit=${includeAttention ? 100 : 5}${includeAttention ? '&includeAttention=true' : ''}`,
    activeDeliveryScopeListSchema,
    request
  )
}

// Compatibility transport until Home's scope flag has completed its rollout.
export function fetchLegacyLiveWork(request: LiveSnapshotRequest) {
  return fetchSnapshot(
    '/api/delivery/active?limit=100&liveOnly=true',
    activeDeliveryWorkListSchema,
    request
  )
}

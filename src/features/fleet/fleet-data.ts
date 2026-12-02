import type { ExecutionBoard, FleetStatus } from '@876/projects/contracts'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'

export const EMPTY_FLEET: FleetStatus = {
  object: 'fleet',
  machines: [],
  protectedRules: [],
  suspendedRoutes: [],
  accounts: [],
}
export const EMPTY_BOARD: ExecutionBoard = { machines: [] }

/** Machines report every 60 s; asking faster only repeats the last answer. */
export const FLEET_REFRESH_MS = 60_000

export async function fetchBoard({
  signal,
}: LiveSnapshotRequest): Promise<LiveSnapshotResult<ExecutionBoard>> {
  const response = await fetch('/api/delivery/fleet/board', {
    signal,
    cache: 'no-store',
  })
  if (response.status === 401 || response.status === 403)
    return { kind: 'auth', status: response.status }
  if (!response.ok) return { kind: 'error', status: response.status }
  const body = (await response.json()) as { data: ExecutionBoard | null }
  if (!body.data || !Array.isArray(body.data.machines))
    return { kind: 'error', status: 502 }
  return {
    kind: 'ok',
    data: body.data,
    etag: null,
    serverNow: Math.floor(Date.now() / 1000),
  }
}

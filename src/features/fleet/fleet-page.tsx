'use client'

import type { FleetStatus, Machine } from '@876/projects/contracts'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'
import { AccountsStrip } from './accounts-strip'
import { MachineAgents } from './machine-agents'
import { MachineCard } from './machine-card'
import { MachineCleanup } from './machine-cleanup'
import { MachineLocks } from './machine-locks'
import { MachineQueue } from './machine-queue'
import { MachineStats } from './machine-stats'

/** Machines report on a 60 second heartbeat; asking faster only repeats the last answer. */
export const FLEET_REFRESH_MS = 60_000

/** Execution ids and pids the machine says may be stopped, with their reason. */
export function stoppableOf(machine: Machine): Map<string, string> {
  const map = new Map<string, string>()
  for (const candidate of machine.stopCandidates) {
    if (candidate.executionId) map.set(candidate.executionId, candidate.reason)
    map.set(`pid:${candidate.pid}`, candidate.reason)
  }
  return map
}

export async function fetchFleet({
  signal,
}: LiveSnapshotRequest): Promise<LiveSnapshotResult<FleetStatus>> {
  const response = await fetch('/api/delivery/fleet', {
    signal,
    cache: 'no-store',
  })
  if (response.status === 401 || response.status === 403)
    return { kind: 'auth', status: response.status }
  if (!response.ok) return { kind: 'error', status: response.status }
  const body = (await response.json()) as { data: FleetStatus | null }
  if (!body.data || !Array.isArray(body.data.machines))
    return { kind: 'error', status: 502 }
  return {
    kind: 'ok',
    data: body.data,
    etag: null,
    serverNow: Math.floor(Date.now() / 1000),
  }
}

const refreshInterval = () => FLEET_REFRESH_MS

export function FleetPage({
  initialFleet,
  initialError = false,
  generatedAt,
}: {
  initialFleet: FleetStatus
  initialError?: boolean
  generatedAt: number
}) {
  const live = useLiveSnapshot(
    initialFleet,
    generatedAt,
    initialError ? 'error' : 'ok',
    true,
    fetchFleet,
    refreshInterval
  )
  const fleet = live.data
  return (
    <div className="@container space-y-6">
      {live.failed || live.authRequired ? (
        <ProjectsNotice
          title="The fleet could not be refreshed"
          description={
            live.authRequired
              ? live.status === 403
                ? 'Agents are not enabled for this workspace, or you do not have access.'
                : 'Sign in again to view the fleet.'
              : 'Showing the last available machines.'
          }
        />
      ) : null}
      <AccountsStrip fleet={fleet} now={live.now} />
      {fleet.machines.length === 0 ? (
        <ProjectsCard>
          <ProjectsEmptyState
            title="No machines enrolled."
            description="Machines appear here once the 876 daemon runs on them."
          />
        </ProjectsCard>
      ) : (
        <ul
          aria-label="Machines"
          className="grid gap-4 @min-[56rem]:grid-cols-2"
        >
          {fleet.machines.map((machine) => (
            <li key={machine.id} className="min-w-0">
              <MachineCard machine={machine}>
                <MachineAgents
                  machine={machine}
                  now={live.now}
                  stoppable={stoppableOf(machine)}
                />
                <MachineQueue machine={machine} now={live.now} />
                <MachineLocks machine={machine} now={live.now} />
                <MachineCleanup machine={machine} now={live.now} />
                <MachineStats machine={machine} />
              </MachineCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

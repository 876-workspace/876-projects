'use client'

import { useMemo } from 'react'
import type {
  ExecutionBoard,
  FleetStatus,
  Machine,
} from '@876/projects/contracts'
import { useLiveSnapshot } from '@/features/agents/polling/use-live-snapshot'
import type {
  LiveSnapshotRequest,
  LiveSnapshotResult,
} from '@/types/agent-session-polling'
import { EMPTY_BOARD, FLEET_REFRESH_MS, fetchBoard } from './fleet-data'
import {
  machineLoad,
  machineState,
  requestsOnMachine,
} from './fleet-view-model'
import { MachineAgents } from './machine-agents'
import { MachineCard } from './machine-card'
import { MachineCleanup } from './machine-cleanup'
import { MachineLocks } from './machine-locks'
import { machinesSummary, machineStatusReason } from './machine-model'
import { MachineQueue } from './machine-queue'
import { MachineStats } from './machine-stats'
import { MachineWorkers } from './machine-workers'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'

export { FLEET_REFRESH_MS }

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

/** States people should look at first; the rest follow by name. */
const STATE_RANK: Record<string, number> = {
  degraded: 0,
  'at-capacity': 1,
  stale: 2,
  draining: 3,
  online: 4,
  offline: 5,
}

/**
 * Machines: one sentence on what needs you, then one card per machine with
 * its state and why, three meters, and its active and stuck agents.
 */
export function FleetPage({
  initialFleet,
  initialBoard = EMPTY_BOARD,
  initialError = false,
  generatedAt,
}: {
  initialFleet: FleetStatus
  initialBoard?: ExecutionBoard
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
  const board = useLiveSnapshot(
    initialBoard,
    generatedAt,
    initialError ? 'error' : 'ok',
    true,
    fetchBoard,
    refreshInterval
  ).data
  const fleet = live.data

  const entries = useMemo(
    () =>
      fleet.machines
        .map((machine) => {
          const requests = requestsOnMachine(board, machine.id)
          const state = machineState(machine, requests, live.now)
          const load = machineLoad(machine, requests)
          return {
            machine,
            requests,
            state,
            load,
            reason: machineStatusReason(
              machine,
              state,
              load,
              requests,
              live.now
            ),
          }
        })
        .sort(
          (a, b) =>
            (STATE_RANK[a.state] ?? 9) - (STATE_RANK[b.state] ?? 9) ||
            a.machine.label.localeCompare(b.machine.label)
        ),
    [fleet.machines, board, live.now]
  )

  return (
    <div className="@container space-y-6 pb-20 md:pb-0">
      {live.failed || live.authRequired ? (
        <Callout
          tone="negative"
          role="alert"
          label="The fleet could not be refreshed"
        >
          {live.authRequired
            ? live.status === 403
              ? 'Agents are not enabled for this workspace, or you do not have access.'
              : 'Sign in again to view the fleet.'
            : 'Showing the last available machines.'}
        </Callout>
      ) : null}

      {entries.length === 0 ? (
        <Card>
          <CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No machines enrolled.</EmptyTitle>
                <EmptyDescription>
                  Machines appear here once the 876 daemon runs on them.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <>
          <p data-testid="machines-summary" className="text-fg text-body">
            {machinesSummary(entries)}
          </p>
          <ul
            aria-label="Machines"
            className="grid gap-4 @min-[56rem]:grid-cols-2"
          >
            {entries.map(({ machine, requests, state, load, reason }) => (
              <li key={machine.id} className="min-w-0">
                <MachineCard
                  machine={machine}
                  state={state}
                  reason={reason}
                  load={load}
                  details={
                    <>
                      <MachineQueue machine={machine} now={live.now} />
                      <MachineLocks machine={machine} now={live.now} />
                      <MachineCleanup machine={machine} now={live.now} />
                      <MachineStats machine={machine} />
                    </>
                  }
                >
                  <MachineWorkers machine={machine} requests={requests} />
                  <MachineAgents
                    machine={machine}
                    now={live.now}
                    stoppable={stoppableOf(machine)}
                  />
                </MachineCard>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

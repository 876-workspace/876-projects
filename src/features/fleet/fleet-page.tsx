'use client'

import { useMemo, useState } from 'react'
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
import { defineTile, resolveDashboard } from '@/lib/dashboards/layout'
import {
  buildCountRankedMetric,
  buildPercentRankedMetric,
  buildTrendMetric,
  parseCalendarDateSeconds,
} from '@/features/reports/dashboard-metrics'
import {
  DashboardKpiStrip,
  type DashboardKpiItem,
} from '@/features/reports/components/dashboard-kpi-strip'
import { TabbedRankedListTile } from '@/features/reports/components/tabbed-ranked-list-tile'
import { TabbedTrendTile } from '@/features/reports/components/tabbed-trend-tile'
import {
  ActiveFilterChips,
  FilterField,
  ListFilterMenu,
  type ActiveFilterChip,
} from '@/components/patterns/list-filter-menu'
import { NativeSelect } from '@/design-system/forms/native-select'
import { AccountsStrip } from './accounts-strip'
import { EMPTY_BOARD, FLEET_REFRESH_MS, fetchBoard } from './fleet-data'
import { capacityView, diskView, formatGiB, formatMb } from './fleet-model'
import {
  MACHINE_STATE_LABEL,
  machineLoad,
  machineState,
  requestsOnMachine,
  type MachineState,
} from './fleet-view-model'
import { MachineAgents } from './machine-agents'
import { MachineCard } from './machine-card'
import { MachineCleanup } from './machine-cleanup'
import { MachineLocks } from './machine-locks'
import { MachineQueue } from './machine-queue'
import { MachineStats } from './machine-stats'
import { MachineWorkers } from './machine-workers'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { Dashboard } from '@/design-system/data/dashboard'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/design-system/data/empty'

export { FLEET_REFRESH_MS }

const FLEET_TILES = [
  defineTile({
    key: 'fleet-wait-trend',
    title: 'Daily heavy-work waits',
    kind: 'chart',
    sizes: ['wide'],
    defaultSize: 'wide',
    zone: 'grid',
    metrics: ['fleet-wait-minutes', 'fleet-refused-runs'],
  }),
  defineTile({
    key: 'fleet-machines-ranked',
    title: 'Machines overview',
    kind: 'list',
    sizes: ['card'],
    defaultSize: 'card',
    zone: 'grid',
    metrics: ['fleet-workers', 'fleet-memory', 'fleet-disk'],
  }),
] as const

const FLEET_DASHBOARD = resolveDashboard(
  {
    key: 'fleet-machines',
    notices: [],
    actions: [],
    grid: [
      { tile: 'fleet-wait-trend', size: 'wide' },
      { tile: 'fleet-machines-ranked', size: 'card' },
    ],
  },
  FLEET_TILES,
  { permissions: [], modules: [] }
)

const MACHINE_STATES: readonly MachineState[] = [
  'online',
  'at-capacity',
  'degraded',
  'draining',
  'stale',
  'offline',
]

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

  const [stateFilter, setStateFilter] = useState<string>('all')
  const [roleFilter, setRoleFilter] = useState<string>('all')

  const machineEntries = useMemo(
    () =>
      fleet.machines.map((machine) => {
        const requests = requestsOnMachine(board, machine.id)
        return {
          machine,
          requests,
          state: machineState(machine, requests, live.now),
          load: machineLoad(machine, requests),
          capacity: capacityView(machine),
          disk: diskView(machine),
        }
      }),
    [fleet.machines, board, live.now]
  )

  const filteredEntries = useMemo(
    () =>
      machineEntries.filter((entry) => {
        if (stateFilter !== 'all' && entry.state !== stateFilter) return false
        if (roleFilter !== 'all' && entry.machine.role !== roleFilter)
          return false
        return true
      }),
    [machineEntries, stateFilter, roleFilter]
  )

  const kpis = useMemo<DashboardKpiItem[]>(() => {
    const total = machineEntries.length
    const online = machineEntries.filter((e) => e.machine.online).length
    const attention = machineEntries.filter(
      (e) =>
        e.state === 'at-capacity' ||
        e.state === 'degraded' ||
        e.state === 'stale'
    ).length
    const totalRunning = machineEntries.reduce(
      (sum, e) => sum + e.load.running,
      0
    )
    const totalWaiting = machineEntries.reduce(
      (sum, e) => sum + e.load.waiting,
      0
    )
    const totalAgents = machineEntries.reduce(
      (sum, e) => sum + e.machine.agents.length,
      0
    )
    const totalReservedMb = machineEntries.reduce(
      (sum, e) => sum + e.load.reservedMb,
      0
    )
    const freeBytesList = machineEntries
      .map((e) => e.capacity.availableBytes)
      .filter((bytes): bytes is number => bytes !== null)
    const totalFreeBytes =
      freeBytesList.length > 0
        ? freeBytesList.reduce((sum, bytes) => sum + bytes, 0)
        : null

    const readyAccounts = fleet.accounts.filter(
      (account) => account.status !== 'exhausted'
    ).length
    const exhaustedAccounts = fleet.accounts.length - readyAccounts

    const items: DashboardKpiItem[] = [
      {
        key: 'machines-online',
        label: 'Machines online',
        value: `${online} / ${total}`,
        valueTone: total > 0 && online === 0 ? 'bad' : undefined,
        hint: attention > 0 ? `${attention} needing attention` : undefined,
      },
      {
        key: 'running-workers',
        label: 'Running workers',
        value: totalRunning,
        hint:
          totalAgents > 0 ? `${totalAgents} processes reported` : undefined,
      },
      {
        key: 'waiting-workers',
        label: 'Waiting',
        value: totalWaiting,
        valueTone: totalWaiting > 0 ? 'warn' : undefined,
      },
      {
        key: 'reserved-memory',
        label: 'Reserved memory',
        value: totalReservedMb > 0 ? formatMb(totalReservedMb) : 'None',
        hint:
          totalFreeBytes !== null
            ? `${formatGiB(totalFreeBytes)} free`
            : undefined,
      },
    ]

    if (fleet.accounts.length > 0) {
      items.push({
        key: 'accounts-ready',
        label: 'Accounts ready',
        value: `${readyAccounts} / ${fleet.accounts.length}`,
        valueTone: exhaustedAccounts > 0 ? 'bad' : undefined,
        hint:
          exhaustedAccounts > 0
            ? `${exhaustedAccounts} out of quota`
            : undefined,
      })
    }

    return items
  }, [machineEntries, fleet.accounts])

  const dashboardMetrics = useMemo(() => {
    const byDate = new Map<string, { waitSeconds: number; refused: number }>()
    for (const entry of filteredEntries) {
      for (const day of entry.machine.heavyStats?.daily ?? []) {
        const existing = byDate.get(day.date) ?? { waitSeconds: 0, refused: 0 }
        existing.waitSeconds += Math.round(day.waitMinutes * 60)
        existing.refused += day.exit75Count
        byDate.set(day.date, existing)
      }
    }
    const sortedDates = [...byDate.entries()].sort(([a], [b]) =>
      a.localeCompare(b)
    )
    const waitTrend = buildTrendMetric({
      key: 'fleet-wait-minutes',
      unit: 'duration',
      granularity: 'day',
      buckets: sortedDates.flatMap(([date, entry]) => {
        const start = parseCalendarDateSeconds(date)
        return start === null
          ? []
          : [{ start, end: start + 86_400, value: entry.waitSeconds }]
      }),
    })
    const refusedTrend = buildTrendMetric({
      key: 'fleet-refused-runs',
      unit: 'count',
      granularity: 'day',
      buckets: sortedDates.flatMap(([date, entry]) => {
        const start = parseCalendarDateSeconds(date)
        return start === null
          ? []
          : [{ start, end: start + 86_400, value: entry.refused }]
      }),
    })

    const hasBoardWorkers = filteredEntries.some((e) => e.load.running > 0)
    const workersMetric = buildCountRankedMetric(
      'fleet-workers',
      filteredEntries.map((entry) => ({
        key: entry.machine.id,
        label: entry.machine.label,
        value: hasBoardWorkers
          ? entry.load.running
          : entry.machine.agents.length,
      }))
    )
    const memoryMetric = buildPercentRankedMetric(
      'fleet-memory',
      filteredEntries
        .filter((entry) => entry.capacity.usedPercent !== null)
        .map((entry) => ({
          key: entry.machine.id,
          label: entry.machine.label,
          value: entry.capacity.usedPercent!,
        }))
    )
    const diskMetric = buildPercentRankedMetric(
      'fleet-disk',
      filteredEntries
        .filter((entry) => entry.disk.usedPercent !== null)
        .map((entry) => ({
          key: entry.machine.id,
          label: entry.machine.label,
          value: entry.disk.usedPercent!,
        }))
    )

    return {
      waitTrend,
      refusedTrend,
      hasBoardWorkers,
      workersMetric,
      memoryMetric,
      diskMetric,
    }
  }, [filteredEntries])

  const activeChips: ActiveFilterChip[] = []
  if (stateFilter !== 'all') {
    activeChips.push({
      id: 'state',
      field: 'State',
      value: MACHINE_STATE_LABEL[stateFilter as MachineState] ?? stateFilter,
      onRemove: () => setStateFilter('all'),
      removeLabel: 'Remove state filter',
    })
  }
  if (roleFilter !== 'all') {
    activeChips.push({
      id: 'role',
      field: 'Role',
      value: roleFilter === 'interactive' ? 'Interactive' : 'Agents',
      onRemove: () => setRoleFilter('all'),
      removeLabel: 'Remove role filter',
    })
  }
  const clearFilters = () => {
    setStateFilter('all')
    setRoleFilter('all')
  }

  return (
    <div className="@container space-y-6">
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

      {fleet.machines.length > 0 ? (
        <>
          {fleet.machines.length > 1 ? (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-end">
                <ListFilterMenu
                  label="Filter"
                  activeCount={activeChips.length}
                  onClear={activeChips.length > 0 ? clearFilters : undefined}
                >
                  <FilterField label="State" htmlFor="fleet-state-filter">
                    <NativeSelect
                      id="fleet-state-filter"
                      value={stateFilter}
                      onChange={(event) => setStateFilter(event.target.value)}
                      className="w-full"
                    >
                      <option value="all">All states</option>
                      {MACHINE_STATES.map((state) => (
                        <option key={state} value={state}>
                          {MACHINE_STATE_LABEL[state]}
                        </option>
                      ))}
                    </NativeSelect>
                  </FilterField>
                  <FilterField label="Role" htmlFor="fleet-role-filter">
                    <NativeSelect
                      id="fleet-role-filter"
                      value={roleFilter}
                      onChange={(event) => setRoleFilter(event.target.value)}
                      className="w-full"
                    >
                      <option value="all">All roles</option>
                      <option value="agents">Agents</option>
                      <option value="interactive">Interactive</option>
                    </NativeSelect>
                  </FilterField>
                </ListFilterMenu>
              </div>
              {activeChips.length > 0 ? (
                <ActiveFilterChips
                  chips={activeChips}
                  onClearAll={clearFilters}
                />
              ) : null}
            </div>
          ) : null}

          <DashboardKpiStrip items={kpis} label="Fleet machine summary" />

          <Dashboard
            dashboard={FLEET_DASHBOARD}
            renderTile={(tile, size) => {
              if (tile.key === 'fleet-wait-trend') {
                return (
                  <TabbedTrendTile
                    title="Daily heavy-work waits"
                    size={size}
                    tabs={[
                      {
                        key: 'wait',
                        label: 'Wait time',
                        result: dashboardMetrics.waitTrend,
                        emptyMessage:
                          'No daily heavy-work wait history reported yet.',
                      },
                      {
                        key: 'refused',
                        label: 'Refused runs',
                        result: dashboardMetrics.refusedTrend,
                        emptyMessage:
                          'No daily heavy-work wait history reported yet.',
                      },
                    ]}
                  />
                )
              }
              return (
                <TabbedRankedListTile
                  title="Workers and load by machine"
                  size={size}
                  tabs={[
                    {
                      key: 'workers',
                      label: 'Workers',
                      metricLabel: dashboardMetrics.hasBoardWorkers
                        ? 'Running'
                        : 'Processes',
                      result: dashboardMetrics.workersMetric,
                      emptyMessage: 'No active workers on machines.',
                    },
                    {
                      key: 'memory',
                      label: 'Memory',
                      metricLabel: '% used',
                      result: dashboardMetrics.memoryMetric,
                      emptyMessage: 'No memory readings reported.',
                    },
                    {
                      key: 'disk',
                      label: 'Disk',
                      metricLabel: '% used',
                      result: dashboardMetrics.diskMetric,
                      emptyMessage: 'No disk readings reported.',
                    },
                  ]}
                />
              )
            }}
          />
        </>
      ) : null}

      <AccountsStrip fleet={fleet} now={live.now} />

      {fleet.machines.length === 0 ? (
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
      ) : filteredEntries.length === 0 ? (
        <Card>
          <CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No machines match these filters.</EmptyTitle>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      ) : (
        <ul
          aria-label="Machines"
          className="grid gap-4 @min-[56rem]:grid-cols-2"
        >
          {filteredEntries.map(({ machine, requests, state, load }) => (
            <li key={machine.id} className="min-w-0">
              <MachineCard machine={machine} state={state} load={load}>
                <MachineWorkers machine={machine} requests={requests} />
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

import {
  formatUsageReadingAge,
  type UsageLimitReading,
} from '@876/projects/usage-ledger'
import type {
  ExecutionBoard,
  ExecutionBoardRequest,
  FleetAccount,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import * as accountsRepository from '../delivery/delivery.accounts-repository.js'
import * as machineRepository from '../delivery/delivery.machine-repository.js'
import { buildFleetAccounts } from '../delivery/delivery.quota-windows.js'
import { executionBoard } from '../execution-requests/index.js'
import {
  MetricUnavailableError,
  type CalcBreakdownRow as CalcBreakdownRowBase,
  type CalcInput,
  type CalcResult,
  type MetricRunner,
} from './statistics.types.js'

/** Fleet metrics count things, so every breakdown value here is a number. */
type CalcBreakdownRow = CalcBreakdownRowBase & { value: number }

const WAITING = ['requested', 'queued', 'blocked']

type RunFacts = { projectId: string; createdByUserId: string | null }
type BoardRequest = ExecutionBoardRequest & {
  machineId: string
  machineLabel: string
}

const plain = (
  value: number,
  breakdown: CalcBreakdownRow[] | null = null
): CalcResult => ({ value, series: null, breakdown })

const sentence = (code: string) => {
  const words = code.toLowerCase().replace(/[-_]/g, ' ')
  return `${words.slice(0, 1).toUpperCase()}${words.slice(1)}`
}

const byValueThenKey = (a: CalcBreakdownRow, b: CalcBreakdownRow) =>
  b.value - a.value || a.key.localeCompare(b.key)

/** Every request on the board, with the machine it belongs to. */
export function boardRequests(board: ExecutionBoard): BoardRequest[] {
  return board.machines.flatMap((machine) =>
    machine.requests.map((request) => ({
      ...request,
      machineId: machine.machineId,
      machineLabel: machine.label,
    }))
  )
}

/** Keeps the requests whose Run the scope and the caller's access allow. */
export function requestsInScope(
  requests: readonly BoardRequest[],
  runs: ReadonlyMap<string, RunFacts>,
  input: Pick<CalcInput, 'scope' | 'access'>
): BoardRequest[] {
  const { scope, access } = input
  if (scope.type === 'organization' && !access) return [...requests]
  if (scope.type !== 'organization' && scope.type !== 'project' && scope.type !== 'user')
    throw new Error(`Fleet metrics have no ${scope.type} scope.`)
  return requests.filter((request) => {
    const run = runs.get(request.runId)
    if (!run) return false
    if (access && !access.projectIds.includes(run.projectId)) return false
    if (scope.type === 'project') return run.projectId === scope.id
    if (scope.type === 'user') return run.createdByUserId === scope.id
    return true
  })
}

async function scopedRequests(
  input: CalcInput
): Promise<{ board: ExecutionBoard; requests: BoardRequest[] }> {
  const board = await executionBoard(
    input.tenantId,
    undefined,
    input.now
  )
  const requests = boardRequests(board)
  if (input.scope.type === 'organization' && !input.access)
    return { board, requests }
  const runIds = [...new Set(requests.map((request) => request.runId))]
  const found = runIds.length
    ? await prisma.run.findMany({
        where: { tenantId: input.tenantId, id: { in: runIds } },
        select: { id: true, projectId: true, createdByUserId: true },
      })
    : []
  const runs = new Map(
    found.map((run) => [
      run.id,
      { projectId: run.projectId, createdByUserId: run.createdByUserId },
    ])
  )
  return { board, requests: requestsInScope(requests, runs, input) }
}

/**
 * Running workers the board has confirmed: the machine is online and the
 * server saw the process or a recent heartbeat. The board downgrades anything
 * else to recovering, so only its `running` state counts.
 */
export function confirmedRunning(
  requests: readonly BoardRequest[],
  limit: number
): CalcResult {
  const running = requests.filter((request) => request.state === 'running')
  const byMachine = new Map<string, CalcBreakdownRow>()
  for (const request of running) {
    const row = byMachine.get(request.machineId)
    if (row) row.value += 1
    else
      byMachine.set(request.machineId, {
        key: request.machineId,
        label: request.machineLabel,
        value: 1,
      })
  }
  return plain(
    running.length,
    [...byMachine.values()].sort(byValueThenKey).slice(0, limit)
  )
}

/** Requests waiting for room, by the reason they wait. */
export function queuedByReason(
  requests: readonly BoardRequest[],
  limit: number
): CalcResult {
  const waiting = requests.filter((request) => WAITING.includes(request.state))
  const byReason = new Map<string, CalcBreakdownRow>()
  for (const request of waiting) {
    const key = request.reasonCode
      ? request.reasonCode.toLowerCase().replace(/_/g, '-')
      : 'none'
    const row = byReason.get(key)
    if (row) row.value += 1
    else
      byReason.set(key, {
        key,
        label: request.reasonCode ? sentence(request.reasonCode) : 'None',
        value: 1,
      })
  }
  return plain(
    waiting.length,
    [...byReason.values()].sort(byValueThenKey).slice(0, limit)
  )
}

/** Free worker slots on online machines whose size is known. */
export function freeSlots(board: ExecutionBoard, limit: number): CalcResult {
  const known = board.machines.filter(
    (machine) =>
      machine.online &&
      machine.slotsFree !== null &&
      machine.slotsFree !== undefined
  )
  if (known.length === 0)
    throw new MetricUnavailableError(
      'metrics/nothing-to-measure',
      'No online machine reports its size, so worker slots cannot be counted.'
    )
  return plain(
    known.reduce((sum, machine) => sum + (machine.slotsFree ?? 0), 0),
    known
      .map((machine) => ({
        key: machine.machineId,
        label: machine.label,
        value: machine.slotsFree ?? 0,
      }))
      .sort(byValueThenKey)
      .slice(0, limit)
  )
}

const QUOTA_BASIS = 10_000

/** Basis points of quota left in one window. An exhausted window has none. */
export function remainingBasisPoints(window: UsageLimitReading): number | null {
  if (window.state === 'exhausted') return 0
  if (window.usedPercent === null) return null
  const left = Math.min(100, Math.max(0, 100 - window.usedPercent))
  return Math.round((left / 100) * QUOTA_BASIS)
}

/**
 * One row per account window with its reading's age. Quota is never summed or
 * averaged: the value is the lowest remaining of all windows, and the rows run
 * from the tightest.
 */
export function quotaWindows(
  accounts: readonly Pick<FleetAccount, 'accountRef' | 'label' | 'windows'>[],
  now: number,
  limit: number
): CalcResult {
  const all: CalcBreakdownRow[] = []
  for (const account of accounts) {
    for (const window of account.windows) {
      const remaining = remainingBasisPoints(window)
      if (remaining === null) continue
      const model = window.scopeModel ? ` ${window.scopeModel}` : ''
      all.push({
        key: [account.accountRef, window.harnessKey, window.bucket, window.windowKind, window.scopeModel ?? '']
          .join(':'),
        label: `${account.label}, ${window.windowKind}${model}, read ${formatUsageReadingAge(window.observedAt, now)}`,
        value: remaining,
      })
    }
  }
  if (all.length === 0)
    throw new MetricUnavailableError(
      'metrics/nothing-to-measure',
      'No account has a quota reading yet.'
    )
  all.sort((a, b) => a.value - b.value || a.key.localeCompare(b.key))
  return plain(all[0]!.value, all.slice(0, limit))
}

async function readQuotaAccounts(input: CalcInput, now: number) {
  const [accounts, snapshots] = await Promise.all([
    accountsRepository.listAccounts(input.tenantId),
    machineRepository.listLimitSnapshots(input.tenantId),
  ])
  return buildFleetAccounts({ accounts, snapshots, suspendedRoutes: [], now })
}

export const fleetMetricRunners: Record<string, MetricRunner> = {
  'workers-confirmed-running': async (input) =>
    confirmedRunning((await scopedRequests(input)).requests, input.limit),
  'executions-queued': async (input) =>
    queuedByReason((await scopedRequests(input)).requests, input.limit),
  'worker-slots-free': async (input) =>
    freeSlots(
      await executionBoard(input.tenantId, undefined, input.now),
      input.limit
    ),
  'quota-remaining': async (input) => {
    const now = input.now
    return quotaWindows(await readQuotaAccounts(input, now), now, input.limit)
  },
}

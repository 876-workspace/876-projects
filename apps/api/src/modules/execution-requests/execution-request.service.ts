import { scopesOverlap } from '@876/projects/path-claims'
import type {
  AcknowledgeExecutionRequest,
  ClaimExecutionRequest,
  ClaimResult,
  ExecutionBoard,
  ExecutionBoardObservedProcess,
  ExecutionBoardOrchestrator,
  ExecutionRequest,
  FinishExecutionRequest,
  MoveExecutionRequest,
  PostExecutionRequest,
  ReleaseExecutionRequest,
} from '@876/projects/contracts'
import { randomUUID } from 'node:crypto'
import { Prisma, type RunDispatchItem } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  canSee,
  type FleetViewer,
} from '../delivery/delivery.fleet-access.js'
import { ORPHAN_SILENCE_SECONDS } from '../delivery/delivery.execution-sweep.js'
import {
  TERMINAL_RUN_STATUSES,
  UNPLANNED_ACTOR_ID,
} from '../delivery/delivery.lifecycle.js'
import {
  canonicalizeMachines,
  latestTimestamp,
  observedProcessIds,
} from '../delivery/delivery.machine-identity.js'
import { liveClaimWhere } from '../issue-claims/issue-claim.reads.js'
import type { ServiceResult } from '../delivery/delivery.service.js'
import {
  decideClaim,
  exitState,
  HOLDING_STATES,
  REQUEST_EXPIRY_SECONDS,
  RESERVATION_LEASE_SECONDS,
  RUNNING_LEASE_SECONDS,
  TERMINAL_STATES,
  waitState,
  WAITING_STATES,
  type ReasonCode,
  type WaitingRequest,
} from './execution-request.policy.js'

/** A machine whose heartbeat is older than this is offline on the board. */
const MACHINE_ONLINE_SECONDS = 180
const TERMINAL_RUNTIME_STATUSES = new Set([
  'exited',
  'startup_failed',
  'cancelled',
  'lost',
])

function latestOf(
  ...values: readonly (bigint | null | undefined)[]
): bigint | null {
  let best: bigint | null = null
  for (const value of values) best = latestTimestamp(best, value)
  return best
}

type ParsedObservedProcess = {
  pid: number
  startTime: string
  harness: string
  cwd: string | null
  rssBytes: number | null
  startedAt: number | null
  account: string | null
  executionId: string | null
  protected: boolean
  protectedReason: string | null
}

function parseObservedProcessEntries(raw: unknown): ParsedObservedProcess[] {
  if (!Array.isArray(raw)) return []
  const entries: ParsedObservedProcess[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    if (
      typeof rec.pid !== 'number' ||
      !Number.isInteger(rec.pid) ||
      rec.pid <= 0
    )
      continue
    const rssBytes =
      typeof rec.rssBytes === 'number' &&
      Number.isFinite(rec.rssBytes) &&
      rec.rssBytes >= 0
        ? rec.rssBytes
        : null
    const startedAt =
      typeof rec.startedAt === 'number' &&
      Number.isFinite(rec.startedAt) &&
      rec.startedAt >= 0
        ? Math.floor(rec.startedAt)
        : null
    entries.push({
      pid: rec.pid,
      startTime: typeof rec.startTime === 'string' ? rec.startTime : '',
      harness:
        typeof rec.harness === 'string' && rec.harness.trim()
          ? rec.harness.trim()
          : 'unknown',
      cwd: typeof rec.cwd === 'string' && rec.cwd ? rec.cwd : null,
      rssBytes,
      startedAt,
      account:
        typeof rec.account === 'string' && rec.account ? rec.account : null,
      executionId:
        typeof rec.executionId === 'string' && rec.executionId.trim()
          ? rec.executionId.trim()
          : null,
      protected: rec.protected === true,
      protectedReason:
        typeof rec.protectedReason === 'string' && rec.protectedReason
          ? rec.protectedReason
          : null,
    })
  }
  return entries
}

function bytesToMemoryMb(rssBytes: number | null): number | null {
  if (rssBytes === null || !Number.isFinite(rssBytes) || rssBytes < 0)
    return null
  return Math.round(rssBytes / (1024 * 1024))
}

function sumExternalObservedMemoryMb(
  observedProcesses: unknown,
  managedKeys: ReadonlySet<string>,
  managedPids: ReadonlySet<number>
): number {
  let bytes = 0
  for (const proc of parseObservedProcessEntries(observedProcesses)) {
    if (proc.rssBytes === null || proc.rssBytes <= 0) continue
    if (proc.executionId && managedKeys.has(proc.executionId)) continue
    if (managedPids.has(proc.pid)) continue
    bytes += proc.rssBytes
  }
  return Math.round(bytes / (1024 * 1024))
}

type Item = RunDispatchItem
type Tx = Prisma.TransactionClient

type RequestSpec = {
  after: string[]
  join: boolean
  accountRef: string | null
  routes: { machineId: string; accountRef?: string | null }[]
  repository: string | null
  branch: string | null
  scopePaths: string[]
}

function specOf(item: Item): RequestSpec {
  const spec = (item.spec ?? {}) as Partial<RequestSpec>
  return {
    after: spec.after ?? [],
    join: spec.join ?? false,
    accountRef: spec.accountRef ?? null,
    routes: spec.routes ?? [],
    repository: spec.repository ?? null,
    branch: spec.branch ?? null,
    scopePaths: spec.scopePaths ?? [],
  }
}

const inStates = (states: readonly string[]) => ({ in: [...states] })

function isBoardMachineOnline(
  machine: { lastHeartbeatAt: bigint | null; sampledAt?: bigint | null },
  now: number
): boolean {
  const freshAt = latestTimestamp(machine.lastHeartbeatAt, machine.sampledAt)
  return (
    freshAt !== null &&
    now - Number(freshAt) <= MACHINE_ONLINE_SECONDS
  )
}

type SerializeContext = {
  attemptNumbers?: ReadonlyMap<string, number>
  offlineMachines?: ReadonlySet<string>
  aliveExecutionKeys?: ReadonlySet<string>
  canonicalMachineIds?: ReadonlyMap<string, string>
}

async function serialize(
  tenantId: string,
  items: readonly Item[],
  now: number,
  context: SerializeContext = {}
): Promise<ExecutionRequest[]> {
  const {
    attemptNumbers,
    offlineMachines,
    aliveExecutionKeys,
    canonicalMachineIds,
  } = context
  const taskIds = [...new Set(items.map((item) => item.taskId))]
  const executions = taskIds.length
    ? await prisma.execution.findMany({
        where: { tenantId, id: { in: taskIds } },
        select: {
          id: true,
          runId: true,
          assignedIssueId: true,
          run: { select: { issueId: true } },
        },
      })
    : []
  const executionById = new Map(executions.map((row) => [row.id, row]))
  const resolved = items.map((item) => {
    const execution = executionById.get(item.taskId)
    return {
      item,
      runId: execution?.runId ?? item.runId,
      issueId: execution?.assignedIssueId ?? execution?.run.issueId ?? item.issueId,
    }
  })
  const issueIds = [...new Set(resolved.map((entry) => entry.issueId))]
  const issues = issueIds.length
    ? await prisma.issue.findMany({
        where: { tenantId, id: { in: issueIds } },
        select: { id: true, identifier: true, creatorActorId: true },
      })
    : []
  const identifiers = new Map(
    issues.map((issue) => [
      issue.id,
      (issue as { creatorActorId?: string | null }).creatorActorId ===
      UNPLANNED_ACTOR_ID
        ? null
        : issue.identifier,
    ])
  )
  return resolved.map(({ item, runId, issueId }) => {
    const machineId = item.machineId
      ? (canonicalMachineIds?.get(item.machineId) ?? item.machineId)
      : null
    const machineOffline =
      machineId !== null && (offlineMachines?.has(machineId) ?? false)
    const open = !(TERMINAL_STATES as readonly string[]).includes(item.state)
    const confirmedAlive =
      !machineOffline &&
      open &&
      (aliveExecutionKeys?.has(item.taskId) ?? false)
    const lapsed =
      !confirmedAlive &&
      (HOLDING_STATES as readonly string[]).includes(item.state) &&
      item.state !== 'recovering' &&
      item.leaseExpiresAt !== null &&
      Number(item.leaseExpiresAt) <= now
    const state = confirmedAlive
      ? item.state === 'starting'
        ? 'starting'
        : 'running'
      : lapsed
        ? 'recovering'
        : item.state
    const waiting = (WAITING_STATES as readonly string[]).includes(item.state)
    const reasonCode = confirmedAlive
      ? null
      : (lapsed || state === 'recovering' || (waiting && !item.reasonCode)) &&
          machineOffline
        ? 'MACHINE_OFFLINE'
        : state === 'recovering' &&
            item.reasonCode === 'MACHINE_OFFLINE' &&
            !machineOffline
          ? null
          : item.reasonCode
    const reasonDetail = confirmedAlive
      ? null
      : reasonCode === item.reasonCode
        ? item.reasonDetail
        : null
    return {
      id: item.id,
      key: item.taskId,
      state: state as ExecutionRequest['state'],
      reasonCode: reasonCode as ExecutionRequest['reasonCode'],
      reasonDetail,
      machineId,
      orchestratorId: item.parentExecutionId,
      runId,
      issueId,
      issueIdentifier: identifiers.get(issueId) ?? null,
      memoryMb: item.memoryMb,
      accountRef: specOf(item).accountRef,
      ageSeconds: Math.max(0, now - Number(item.createdAt)),
      expiresAt: item.expiresAt === null ? null : Number(item.expiresAt),
      leaseId: item.leaseId,
      attemptNumber: attemptNumbers?.get(item.id) ?? item.attemptCount ?? null,
    }
  })
}

/** Posts a request. Posting the same key again returns the live request; an ended one starts over. */
export async function postExecutionRequest(
  tenantId: string,
  input: PostExecutionRequest,
  now: number
): Promise<ServiceResult<ExecutionRequest>> {
  const run = await prisma.run.findFirst({
    where: { tenantId, id: input.runId },
    select: { id: true, issueId: true },
  })
  if (!run) return { data: null, error: getError('projects/not-found') }
  // Attribute the request to the worker Execution's own assigned Issue (falling
  // back to its Run's Issue) rather than blindly inheriting the Run's bucket.
  const execution = await prisma.execution.findFirst({
    where: { tenantId, id: input.key },
    select: {
      id: true,
      runId: true,
      assignedIssueId: true,
      run: { select: { issueId: true } },
    },
  })
  const runId = execution?.runId ?? run.id
  const issueId = execution?.assignedIssueId ?? execution?.run.issueId ?? run.issueId
  const spec: RequestSpec = {
    after: input.after,
    join: input.join ?? false,
    accountRef: input.accountRef ?? null,
    routes: input.routes,
    repository: input.repository ?? null,
    branch: input.branch ?? null,
    scopePaths: input.scopePaths,
  }
  await prisma.runDispatchItem.createMany({
    data: [
      {
        id: generateId('dispatchItem'),
        tenantId,
        runId,
        parentExecutionId: input.parentExecutionId,
        issueId,
        taskId: input.key,
        briefId: input.briefId,
        spec: spec as unknown as Prisma.InputJsonObject,
        policy: {},
        state: 'requested',
        machineId: input.machineId,
        memoryMb: input.memoryMb,
        expiresAt: BigInt(now + REQUEST_EXPIRY_SECONDS),
        createdAt: BigInt(now),
        updatedAt: BigInt(now),
      },
    ],
    skipDuplicates: true,
  })
  // An ended request with this key starts over; a live one is left alone.
  await prisma.runDispatchItem.updateMany({
    where: {
      runId,
      taskId: input.key,
      state: inStates(TERMINAL_STATES),
    },
    data: {
      state: 'requested',
      parentExecutionId: input.parentExecutionId,
      issueId,
      spec: spec as unknown as Prisma.InputJsonObject,
      machineId: input.machineId,
      memoryMb: input.memoryMb,
      reasonCode: null,
      reasonDetail: null,
      leaseId: null,
      leaseExpiresAt: null,
      expiresAt: BigInt(now + REQUEST_EXPIRY_SECONDS),
      createdAt: BigInt(now),
      updatedAt: BigInt(now),
    },
  })
  const item = await prisma.runDispatchItem.findUniqueOrThrow({
    where: { runId_taskId: { runId, taskId: input.key } },
  })
  return { data: (await serialize(tenantId, [item], now))[0]!, error: null }
}

/**
 * One claim round for a machine. Rounds for one machine run one at a time
 * (advisory lock), so two orchestrators cannot both take its last slot: the
 * loser stays queued with its reason. The machine reports its real processes,
 * and a lapsed reservation is reconciled against them before anything is
 * reassigned.
 */
export async function claimExecutionRequest(
  tenantId: string,
  machineId: string,
  input: ClaimExecutionRequest,
  now: number
): Promise<ClaimResult> {
  const live = new Map(input.live.map((entry) => [entry.key, entry]))
  const holds = new Map(input.holds.map((hold) => [hold.key, hold]))
  const outcome = await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${`execution-request:${tenantId}:${machineId}`}, 0))::text`
      )
      await expireAndReconcile(
        tx,
        tenantId,
        machineId,
        live,
        input.keys ?? [],
        now
      )

      const holding = await tx.runDispatchItem.findMany({
        where: { tenantId, machineId, state: inStates(HOLDING_STATES) },
      })
      const waitingRows = await tx.runDispatchItem.findMany({
        where: {
          tenantId,
          machineId,
          state: inStates(WAITING_STATES),
          ...(input.keys ? { taskId: { in: input.keys } } : {}),
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      })
      const waiting: WaitingRequest[] = []
      for (const row of waitingRows) {
        const hold = holds.get(row.taskId)
        waiting.push({
          id: row.id,
          orchestratorId: row.parentExecutionId,
          createdAt: Number(row.createdAt),
          memoryMb: row.memoryMb ?? 0,
          gate: hold ?? (await serverGate(tx, tenantId, row)),
        })
      }
      let observedMb = 0
      if (input.capacity.observedMemoryMb !== undefined) {
        observedMb = Math.max(0, Math.round(input.capacity.observedMemoryMb))
      } else if (waitingRows.length > 0) {
        const machineRows = await tx.machine.findMany({
          where: { tenantId, id: machineId },
          select: { id: true, observedProcesses: true },
        })
        const machineRow = machineRows[0]
        if (machineRow?.observedProcesses) {
          const managedKeys = new Set<string>([
            ...live.keys(),
            ...holding.map((row) => row.taskId),
          ])
          const managedPids = new Set<number>()
          for (const entry of live.values()) {
            if (typeof entry.pid === 'number' && entry.pid > 0)
              managedPids.add(entry.pid)
          }
          observedMb = sumExternalObservedMemoryMb(
            machineRow.observedProcesses,
            managedKeys,
            managedPids
          )
        }
      }
      const decision = decideClaim({
        waiting,
        occupancy: {
          holding: holding.length,
          unstartedMb: holding
            .filter((row) => row.state === 'reserved' || row.state === 'starting')
            .reduce((sum, row) => sum + (row.memoryMb ?? 0), 0),
          observedMb,
        },
        capacity: input.capacity,
        now,
      })

      let claimedId: string | null = null
      let claimedAttempt: number | null = null
      if (decision.winnerId) {
        const row = waitingRows.find((entry) => entry.id === decision.winnerId)!
        const attemptNumber = row.attemptCount + 1
        const leaseId = randomUUID()
        const leaseExpiresAt = BigInt(now + RESERVATION_LEASE_SECONDS)
        const moved = await tx.runDispatchItem.updateMany({
          where: { id: row.id, state: inStates(WAITING_STATES) },
          data: {
            state: 'reserved',
            reasonCode: null,
            reasonDetail: null,
            leaseId,
            leaseExpiresAt,
            attemptCount: attemptNumber,
            updatedAt: BigInt(now),
          },
        })
        if (moved.count === 1) {
          await tx.runDispatchAttempt.create({
            data: {
              id: generateId('dispatchAttempt'),
              tenantId,
              itemId: row.id,
              attemptNumber,
              leaseId,
              executionId: row.taskId,
              status: 'running',
              harness: 'unknown',
              workerHost: machineId,
              startedAt: BigInt(now),
              heartbeatAt: BigInt(now),
              leaseExpiresAt,
            },
          })
          claimedId = row.id
          claimedAttempt = attemptNumber
        }
      }
      for (const row of waitingRows) {
        if (row.id === claimedId) continue
        const wait = decision.waits.get(row.id)
        if (!wait) continue
        const state = waitState(wait.code)
        const renewExpiry =
          input.keys !== undefined &&
          row.expiresAt !== null &&
          row.expiresAt <= BigInt(now + REQUEST_EXPIRY_SECONDS / 2)
        const changed =
          row.state !== state ||
          row.reasonCode !== wait.code ||
          row.reasonDetail !== wait.detail
        if (!changed && !renewExpiry) continue
        await tx.runDispatchItem.updateMany({
          where: { id: row.id, state: inStates(WAITING_STATES) },
          data: {
            state,
            reasonCode: wait.code,
            reasonDetail: wait.detail,
            ...(renewExpiry
              ? { expiresAt: BigInt(now + REQUEST_EXPIRY_SECONDS) }
              : {}),
            updatedAt: BigInt(now),
          },
        })
      }
      return { claimedId, claimedAttempt }
    },
    { timeout: 20_000, maxWait: 20_000 }
  )

  const rows = await prisma.runDispatchItem.findMany({
    where: {
      tenantId,
      machineId,
      OR: [
        { state: inStates(WAITING_STATES) },
        ...(outcome.claimedId ? [{ id: outcome.claimedId }] : []),
      ],
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  const serialized = await serialize(tenantId, rows, now, {
    attemptNumbers:
      outcome.claimedId && outcome.claimedAttempt
        ? new Map([[outcome.claimedId, outcome.claimedAttempt]])
        : undefined,
  })
  const ended = input.keys?.length
    ? await prisma.runDispatchItem.findMany({
        where: {
          tenantId,
          machineId,
          taskId: { in: input.keys },
          state: { in: ['expired', 'cancelled'] },
        },
        select: { taskId: true, state: true },
      })
    : []
  return {
    claimed: serialized.find((row) => row.id === outcome.claimedId) ?? null,
    waiting: serialized.filter((row) => row.id !== outcome.claimedId),
    ended: ended.map((row) => ({
      key: row.taskId,
      state: row.state as ClaimResult['ended'][number]['state'],
    })),
  }
}

async function expireAndReconcile(
  tx: Tx,
  tenantId: string,
  machineId: string,
  live: ReadonlyMap<string, { pid?: number | null; startTime?: string | null }>,
  queuedKeys: readonly string[],
  now: number
) {
  const liveKeys = [...live.keys()]
  const activeKeys = [...new Set([...liveKeys, ...queuedKeys])]
  await tx.runDispatchItem.updateMany({
    where: {
      tenantId,
      machineId,
      state: inStates(WAITING_STATES),
      expiresAt: { lte: BigInt(now) },
      ...(activeKeys.length > 0 ? { taskId: { notIn: activeKeys } } : {}),
    },
    data: { state: 'expired', reasonCode: null, reasonDetail: null, updatedAt: BigInt(now) },
  })
  // A lease nobody renewed stops counting as held until the machine says
  // what it is really running — unless another online machine already reports
  // the worker alive via its heartbeat or runtime binding.
  const lapsedItems = await tx.runDispatchItem.findMany({
    where: {
      tenantId,
      state: { in: ['reserved', 'starting', 'running'] },
      leaseExpiresAt: { lte: BigInt(now) },
    },
    select: { id: true, taskId: true, machineId: true, state: true },
  })
  if (lapsedItems.length > 0) {
    const lapsedMachineIds = [
      ...new Set(
        lapsedItems
          .map((item) => item.machineId)
          .filter((id): id is string => id !== null)
      ),
    ]
    const lapsedMachines = lapsedMachineIds.length
      ? await tx.machine.findMany({
          where: { tenantId, id: { in: lapsedMachineIds } },
          select: {
            id: true,
            sampledAt: true,
            lastHeartbeatAt: true,
            observedProcesses: true,
          },
        })
      : []
    const machineById = new Map(lapsedMachines.map((m) => [m.id, m]))
    const otherRunningKeys = lapsedItems
      .filter(
        (item) =>
          item.machineId !== null &&
          item.machineId !== machineId &&
          (item.state === 'reserved' ||
            item.state === 'starting' ||
            item.state === 'running')
      )
      .map((item) => item.taskId)
    const freshCutoff = BigInt(now - RUNNING_LEASE_SECONDS)
    const activeBindings = otherRunningKeys.length
      ? await tx.executionRuntimeBinding.findMany({
          where: {
            tenantId,
            executionId: { in: otherRunningKeys },
            runtimeStatus: { in: ['starting', 'connected', 'running'] },
          },
          select: {
            executionId: true,
            machineId: true,
            pid: true,
            heartbeatAt: true,
            runtimeUpdatedAt: true,
          },
        })
      : []
    const bindingByExec = new Map(activeBindings.map((b) => [b.executionId, b]))

    const renewIds: string[] = []
    const offlineRecoverIds: string[] = []
    const onlineRecoverIds: string[] = []
    for (const item of lapsedItems) {
      const m = item.machineId ? machineById.get(item.machineId) : undefined
      const isOnline = m ? isBoardMachineOnline(m, now) : false
      if (
        item.machineId !== machineId &&
        (item.state === 'reserved' ||
          item.state === 'starting' ||
          item.state === 'running') &&
        isOnline &&
        m
      ) {
        const observed = observedProcessIds(m.observedProcesses)
        const binding = bindingByExec.get(item.taskId)
        const lastBeat = binding
          ? latestTimestamp(binding.heartbeatAt, binding.runtimeUpdatedAt)
          : null
        const alive =
          observed.executionIds.has(item.taskId) ||
          (binding !== undefined &&
            (binding.machineId === null || binding.machineId === item.machineId) &&
            ((lastBeat !== null && lastBeat > freshCutoff) ||
              (binding.pid !== null && observed.pids.has(binding.pid))))
        if (alive) {
          renewIds.push(item.id)
          continue
        }
      }
      if (isOnline) onlineRecoverIds.push(item.id)
      else offlineRecoverIds.push(item.id)
    }
    if (renewIds.length > 0) {
      const leaseExpiresAt = BigInt(now + RUNNING_LEASE_SECONDS)
      await tx.runDispatchItem.updateMany({
        where: { id: { in: renewIds } },
        data: {
          state: 'running',
          reasonCode: null,
          reasonDetail: null,
          leaseExpiresAt,
          updatedAt: BigInt(now),
        },
      })
      await tx.runDispatchAttempt.updateMany({
        where: { tenantId, itemId: { in: renewIds }, finishedAt: null },
        data: { heartbeatAt: BigInt(now), leaseExpiresAt },
      })
    }
    if (offlineRecoverIds.length > 0) {
      await tx.runDispatchItem.updateMany({
        where: { id: { in: offlineRecoverIds } },
        data: {
          state: 'recovering',
          reasonCode: 'MACHINE_OFFLINE',
          reasonDetail:
            'lease lapsed; waiting for the machine to report its processes',
          updatedAt: BigInt(now),
        },
      })
    }
    if (onlineRecoverIds.length > 0) {
      await tx.runDispatchItem.updateMany({
        where: { id: { in: onlineRecoverIds } },
        data: {
          state: 'recovering',
          reasonCode: null,
          reasonDetail:
            'lease lapsed; waiting for the machine to report its processes',
          updatedAt: BigInt(now),
        },
      })
    }
  }
  // Reconcile both holding items and any waiting items whose process the
  // machine already reports live (e.g. local-fallback start or lapsed lease).
  const holding = await tx.runDispatchItem.findMany({
    where:
      liveKeys.length > 0
        ? {
            tenantId,
            machineId,
            OR: [
              { state: inStates(HOLDING_STATES) },
              { state: inStates(WAITING_STATES), taskId: { in: liveKeys } },
            ],
          }
        : { tenantId, machineId, state: inStates(HOLDING_STATES) },
  })
  for (const row of holding) {
    const seen = live.get(row.taskId)
    const attemptWhere = { itemId: row.id, attemptNumber: row.attemptCount }
    if (seen) {
      await tx.runDispatchItem.update({
        where: { id: row.id },
        data: {
          state: 'running',
          reasonCode: null,
          reasonDetail: null,
          leaseExpiresAt: BigInt(now + RUNNING_LEASE_SECONDS),
          updatedAt: BigInt(now),
        },
      })
      if (row.attemptCount > 0) {
        await tx.runDispatchAttempt.updateMany({
          where: { ...attemptWhere, finishedAt: null },
          data: {
            heartbeatAt: BigInt(now),
            leaseExpiresAt: BigInt(now + RUNNING_LEASE_SECONDS),
            ...(seen.pid ? { workerPid: seen.pid } : {}),
          },
        })
      }
      continue
    }
    const attempt = await tx.runDispatchAttempt.findFirst({ where: attemptWhere })
    const started = attempt?.workerPid != null || row.state === 'running'
    // The machine reports its real processes: a running request with no
    // process is gone; one that never started goes back in line.
    if (started && (row.state === 'running' || row.state === 'recovering')) {
      await tx.runDispatchItem.update({
        where: { id: row.id },
        data: {
          state: 'failed',
          reasonCode: null,
          reasonDetail: 'machine-lost: the machine no longer runs this process',
          leaseId: null,
          leaseExpiresAt: null,
          updatedAt: BigInt(now),
        },
      })
      await tx.runDispatchAttempt.updateMany({
        where: attemptWhere,
        data: { status: 'machine-lost', finishedAt: BigInt(now), summary: 'machine lost' },
      })
    } else if (
      row.state === 'recovering' ||
      (row.leaseExpiresAt !== null && Number(row.leaseExpiresAt) <= now)
    ) {
      await tx.runDispatchItem.update({
        where: { id: row.id },
        data: {
          state: 'queued',
          reasonCode: null,
          reasonDetail: null,
          leaseId: null,
          leaseExpiresAt: null,
          updatedAt: BigInt(now),
        },
      })
      await tx.runDispatchAttempt.updateMany({
        where: attemptWhere,
        data: { status: 'machine-lost', finishedAt: BigInt(now), summary: 'reservation lapsed before the process started' },
      })
    }
  }
}

/** Waits the server knows from claims and dependencies. */
async function serverGate(
  tx: Tx,
  tenantId: string,
  row: Item
): Promise<{ code: ReasonCode; detail: string } | null> {
  const spec = specOf(row)
  if (spec.after.length) {
    const open = await tx.execution.count({
      where: {
        tenantId,
        id: { in: spec.after },
        finishedAt: null,
        sessionOutcome: null,
        status: { in: ['queued', 'running'] },
      },
    })
    if (open > 0)
      return {
        code: 'DEPENDENCY_PENDING',
        detail: `waiting for ${open} dependency execution(s)`,
      }
  }
  if (spec.join) return null
  const execution = await tx.execution.findFirst({
    where: { tenantId, id: row.taskId },
    select: {
      runId: true,
      assignedIssueId: true,
      run: { select: { issueId: true } },
    },
  })
  const issueId =
    execution?.assignedIssueId ?? execution?.run.issueId ?? row.issueId
  const runId = execution?.runId ?? row.runId
  // Reads go through the claim round's own connection: a round that waits on
  // the machine lock must never need a second connection from the pool.
  const other = await tx.issueClaim.findFirst({
    where: {
      tenantId,
      issueId,
      runId: { not: runId },
      ...liveClaimWhere,
    },
    select: { harnessKey: true, machineId: true },
  })
  if (other)
    return {
      code: 'ISSUE_CLAIMED',
      detail: `Issue claimed by ${other.harnessKey ?? 'another run'} on ${other.machineId ?? 'a machine'}`,
    }
  if (spec.repository && spec.scopePaths.length) {
    const overlapping = await tx.issueClaim.findMany({
      where: {
        tenantId,
        repository: spec.repository,
        branch: spec.branch,
        runId: { not: runId },
        issueId: { not: issueId },
        ...liveClaimWhere,
      },
      select: { scopePaths: true, machineId: true },
    })
    const hit = overlapping.find((claim) =>
      scopesOverlap(spec.scopePaths, claim.scopePaths)
    )
    if (hit)
      return {
        code: 'SCOPE_CONFLICT',
        detail: `path scope overlaps a live claim${hit.machineId ? ` on ${hit.machineId}` : ''}`,
      }
  }
  return null
}

async function findOnMachine(tenantId: string, machineId: string, key: string) {
  return prisma.runDispatchItem.findFirst({
    where: { tenantId, machineId, taskId: key },
    orderBy: { createdAt: 'desc' },
  })
}

/** The machine acknowledges a reservation: `starting`, then `running` once the process exists. */
export async function acknowledgeExecutionRequest(
  tenantId: string,
  machineId: string,
  key: string,
  input: AcknowledgeExecutionRequest,
  now: number
): Promise<{ acknowledged: boolean }> {
  const item = await findOnMachine(tenantId, machineId, key)
  if (!item) return { acknowledged: false }
  const leaseExpiresAt = BigInt(
    now + (input.phase === 'running' ? RUNNING_LEASE_SECONDS : RESERVATION_LEASE_SECONDS)
  )
  const moved = await prisma.runDispatchItem.updateMany({
    where: {
      id: item.id,
      leaseId: input.leaseId,
      state: { in: ['reserved', 'starting', 'recovering'] },
    },
    data: {
      state: input.phase,
      reasonCode: null,
      reasonDetail: null,
      leaseExpiresAt,
      updatedAt: BigInt(now),
    },
  })
  if (moved.count === 0) return { acknowledged: false }
  await prisma.runDispatchAttempt.updateMany({
    where: { itemId: item.id, leaseId: input.leaseId },
    data: {
      heartbeatAt: BigInt(now),
      leaseExpiresAt,
      ...(input.pid ? { workerPid: input.pid } : {}),
    },
  })
  return { acknowledged: true }
}

/** Gives a reservation back unused; the request keeps its place in line. */
export async function releaseExecutionRequest(
  tenantId: string,
  machineId: string,
  key: string,
  input: ReleaseExecutionRequest,
  now: number
): Promise<{ released: boolean }> {
  const item = await findOnMachine(tenantId, machineId, key)
  if (!item) return { released: false }
  const moved = await prisma.runDispatchItem.updateMany({
    where: {
      id: item.id,
      leaseId: input.leaseId,
      state: { in: ['reserved', 'starting'] },
    },
    data: {
      state: waitState(input.reasonCode),
      reasonCode: input.reasonCode,
      reasonDetail: input.reasonDetail,
      leaseId: null,
      leaseExpiresAt: null,
      updatedAt: BigInt(now),
    },
  })
  if (moved.count === 0) return { released: false }
  await prisma.runDispatchAttempt.updateMany({
    where: { itemId: item.id, leaseId: input.leaseId },
    data: { status: 'released', finishedAt: BigInt(now), summary: input.reasonDetail },
  })
  return { released: true }
}

/** The request ended. A stale holder (its lease was reassigned) changes nothing. */
export async function finishExecutionRequest(
  tenantId: string,
  machineId: string,
  key: string,
  input: FinishExecutionRequest,
  now: number
): Promise<{ finished: boolean }> {
  const item = await findOnMachine(tenantId, machineId, key)
  if (!item) return { finished: false }
  if ((TERMINAL_STATES as readonly string[]).includes(item.state))
    return { finished: true }
  const holding = (HOLDING_STATES as readonly string[]).includes(item.state)
  if (holding && input.leaseId && item.leaseId && input.leaseId !== item.leaseId)
    return { finished: false }
  const moved = await prisma.runDispatchItem.updateMany({
    where: { id: item.id, state: item.state },
    data: {
      state: exitState(input.exitClass),
      reasonCode: null,
      reasonDetail: input.summary ?? input.exitClass,
      leaseId: null,
      leaseExpiresAt: null,
      updatedAt: BigInt(now),
    },
  })
  if (moved.count === 0) return { finished: false }
  await prisma.runDispatchAttempt.updateMany({
    where: { itemId: item.id, attemptNumber: item.attemptCount, finishedAt: null },
    data: {
      status: input.exitClass,
      finishedAt: BigInt(now),
      summary: input.summary ?? null,
    },
  })
  return { finished: true }
}

export async function cancelExecutionRequest(
  tenantId: string,
  key: string,
  now: number
): Promise<ServiceResult<ExecutionRequest>> {
  const item = await prisma.runDispatchItem.findFirst({
    where: { tenantId, taskId: key, state: { notIn: [...TERMINAL_STATES] } },
    orderBy: { createdAt: 'desc' },
  })
  if (!item) return { data: null, error: getError('projects/not-found') }
  await prisma.runDispatchItem.updateMany({
    where: { id: item.id, state: item.state },
    data: {
      state: 'cancelled',
      reasonCode: null,
      reasonDetail: 'cancelled',
      leaseId: null,
      leaseExpiresAt: null,
      updatedAt: BigInt(now),
    },
  })
  await prisma.runDispatchAttempt.updateMany({
    where: { itemId: item.id, attemptNumber: item.attemptCount, finishedAt: null },
    data: { status: 'cancelled', finishedAt: BigInt(now) },
  })
  const after = await prisma.runDispatchItem.findUniqueOrThrow({ where: { id: item.id } })
  return { data: (await serialize(tenantId, [after], now))[0]!, error: null }
}

/** `--move`: a waiting request goes to another machine or account in its own route list. */
export async function moveExecutionRequest(
  tenantId: string,
  key: string,
  input: MoveExecutionRequest,
  now: number
): Promise<ServiceResult<ExecutionRequest>> {
  const item = await prisma.runDispatchItem.findFirst({
    where: { tenantId, taskId: key, state: inStates(WAITING_STATES) },
    orderBy: { createdAt: 'desc' },
  })
  if (!item) return { data: null, error: getError('projects/not-found') }
  const spec = specOf(item)
  const allowed = spec.routes.some(
    (route) =>
      route.machineId === input.machineId &&
      (input.accountRef == null || route.accountRef === input.accountRef)
  )
  if (!allowed && input.machineId !== item.machineId)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: 'The request has no such machine or account in its route list.',
      }),
    }
  const nextSpec = {
    ...spec,
    accountRef: input.accountRef ?? spec.accountRef,
  }
  await prisma.runDispatchItem.updateMany({
    where: { id: item.id, state: inStates(WAITING_STATES) },
    data: {
      machineId: input.machineId,
      state: 'requested',
      reasonCode: null,
      reasonDetail: null,
      spec: nextSpec as unknown as Prisma.InputJsonObject,
      updatedAt: BigInt(now),
    },
  })
  const after = await prisma.runDispatchItem.findUniqueOrThrow({ where: { id: item.id } })
  return { data: (await serialize(tenantId, [after], now))[0]!, error: null }
}

/** Every open request by machine, as the viewer may see them. */
export async function executionBoard(
  tenantId: string,
  viewer: FleetViewer | undefined,
  now: number
): Promise<ExecutionBoard> {
  const visibleMachines = (
    await prisma.machine.findMany({
      where: { tenantId },
      select: {
        id: true,
        label: true,
        osFingerprint: true,
        sampledAt: true,
        lastHeartbeatAt: true,
        updatedAt: true,
        createdAt: true,
        ownerUserId: true,
        visibility: true,
        observedProcesses: true,
        enrollments: { select: { revokedAt: true } },
      },
      orderBy: [{ label: 'asc' }, { id: 'asc' }],
    })
  ).filter((machine) => canSee(viewer, machine))
  const items = visibleMachines.length
    ? await prisma.runDispatchItem.findMany({
        where: {
          tenantId,
          machineId: { in: visibleMachines.map((machine) => machine.id) },
          state: { notIn: [...TERMINAL_STATES] },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      })
    : []
  const { machines, aliasToCanonical } = canonicalizeMachines(visibleMachines, {
    isOnline: (machine) => isBoardMachineOnline(machine, now),
    keepIds: new Set(
      items
        .map((item) => item.machineId)
        .filter((id): id is string => id !== null)
    ),
  })
  const canonicalIdOf = (id: string) => aliasToCanonical.get(id) ?? id
  const online = new Set(
    machines
      .filter((machine) => isBoardMachineOnline(machine, now))
      .map((machine) => machine.id)
  )
  const offline = new Set(
    machines
      .filter((machine) => !online.has(machine.id))
      .map((machine) => machine.id)
  )

  const visibleMachineIdList = visibleMachines.map((machine) => machine.id)
  const visibleMachineIds = new Set(visibleMachineIdList)
  const canonicalMachineIds = new Set(machines.map((machine) => machine.id))

  // Cross-check live process observations and runtime heartbeats on online
  // machines so a running worker is never shown as queued or
  // recovering/MACHINE_OFFLINE while its machine is online and its process is alive.
  const observedByMachine = new Map<
    string,
    { executionIds: Set<string>; pids: Set<number> }
  >()
  const observedEntriesByMachine = new Map<string, ParsedObservedProcess[]>()
  const observedMachineByExecution = new Map<string, string>()
  const canonicalFirstMachines = [...visibleMachines].sort((a, b) => {
    const aCanon = canonicalIdOf(a.id) === a.id ? 0 : 1
    const bCanon = canonicalIdOf(b.id) === b.id ? 0 : 1
    return aCanon - bCanon
  })
  const seenObservedKeysByMachine = new Map<string, Set<string>>()
  for (const machine of canonicalFirstMachines) {
    const canonicalId = canonicalIdOf(machine.id)
    if (!online.has(canonicalId)) continue
    const parsed = observedProcessIds(machine.observedProcesses)
    const bucket = observedByMachine.get(canonicalId) ?? {
      executionIds: new Set<string>(),
      pids: new Set<number>(),
    }
    for (const executionId of parsed.executionIds) {
      bucket.executionIds.add(executionId)
      if (!observedMachineByExecution.has(executionId))
        observedMachineByExecution.set(executionId, canonicalId)
    }
    for (const pid of parsed.pids) bucket.pids.add(pid)
    observedByMachine.set(canonicalId, bucket)

    const seenKeys =
      seenObservedKeysByMachine.get(canonicalId) ?? new Set<string>()
    const entries = observedEntriesByMachine.get(canonicalId) ?? []
    for (const proc of parseObservedProcessEntries(machine.observedProcesses)) {
      const procKey = `${proc.pid}:${proc.startTime}`
      if (seenKeys.has(procKey)) continue
      seenKeys.add(procKey)
      entries.push(proc)
    }
    seenObservedKeysByMachine.set(canonicalId, seenKeys)
    observedEntriesByMachine.set(canonicalId, entries)
  }

  const bindings = items.length
    ? await prisma.executionRuntimeBinding.findMany({
        where: {
          tenantId,
          executionId: { in: items.map((item) => item.taskId) },
        },
        select: {
          executionId: true,
          machineId: true,
          pid: true,
          runtimeStatus: true,
          heartbeatAt: true,
          runtimeUpdatedAt: true,
        },
      })
    : []
  const bindingByExec = new Map(
    bindings.map((binding) => [binding.executionId, binding])
  )
  const terminalRequestKeys = new Set(
    bindings
      .filter((binding) => TERMINAL_RUNTIME_STATUSES.has(binding.runtimeStatus))
      .map((binding) => binding.executionId)
  )
  const openItems = items.flatMap((item) => {
    if (terminalRequestKeys.has(item.taskId)) return []
    const holdsSlot = (HOLDING_STATES as readonly string[]).includes(item.state)
    const workerMachine = holdsSlot
      ? bindingByExec.get(item.taskId)?.machineId
      : null
    if (!workerMachine || workerMachine === item.machineId) return [item]
    return visibleMachineIds.has(workerMachine)
      ? [{ ...item, machineId: workerMachine }]
      : []
  })
  const aliveExecutionKeys = new Set<string>()
  const requestPidsByMachine = new Map<string, Set<number>>()
  if (openItems.length > 0) {
    const freshCutoff = BigInt(now - RUNNING_LEASE_SECONDS)
    for (const item of openItems) {
      if (item.machineId === null) continue
      const canonicalId = canonicalIdOf(item.machineId)
      if (!online.has(canonicalId)) continue
      const observed = observedByMachine.get(canonicalId)
      const binding = bindingByExec.get(item.taskId)
      if (
        binding?.pid != null &&
        (binding.machineId === null ||
          canonicalIdOf(binding.machineId) === canonicalId)
      ) {
        const pidSet = requestPidsByMachine.get(canonicalId) ?? new Set<number>()
        pidSet.add(binding.pid)
        requestPidsByMachine.set(canonicalId, pidSet)
      }
      if (observed?.executionIds.has(item.taskId)) {
        aliveExecutionKeys.add(item.taskId)
        continue
      }
      if (
        !binding ||
        !['starting', 'connected', 'running'].includes(binding.runtimeStatus) ||
        ((WAITING_STATES as readonly string[]).includes(item.state) &&
          binding.pid === null)
      )
        continue
      if (
        binding.machineId !== null &&
        canonicalIdOf(binding.machineId) !== canonicalId
      )
        continue
      const lastBeat = latestTimestamp(
        binding.heartbeatAt,
        binding.runtimeUpdatedAt
      )
      if (
        (lastBeat !== null && lastBeat > freshCutoff) ||
        (binding.pid !== null && (observed?.pids.has(binding.pid) ?? false))
      ) {
        aliveExecutionKeys.add(item.taskId)
      }
    }
  }

  const requests = await serialize(tenantId, openItems, now, {
    offlineMachines: offline,
    aliveExecutionKeys,
    canonicalMachineIds: aliasToCanonical,
  })
  const allBoardRequestKeys = new Set(requests.map((request) => request.key))

  // Collect every live top-level agent session (orchestrator) on visible
  // machines, together with its Issue and running worker count, so
  // orchestrators see each other before launching.
  const orchestratorsByMachine = new Map<string, ExecutionBoardOrchestrator[]>()
  const orchestratorPidsByMachine = new Map<string, Set<number>>()
  if (visibleMachines.length > 0) {
    const topLevelExecutions = await prisma.execution.findMany({
      where: {
        tenantId,
        parentExecutionId: null,
        finishedAt: null,
        sessionOutcome: null,
        status: { in: ['queued', 'running'] },
        run: { status: { notIn: [...TERMINAL_RUN_STATUSES] } },
      },
      select: {
        id: true,
        runId: true,
        assignedIssueId: true,
        harnessKey: true,
        sessionTitle: true,
        startedAt: true,
        createdAt: true,
        lastServerActivityAt: true,
        lastSessionUpdateAt: true,
        assignedIssue: {
          select: { id: true, identifier: true, creatorActorId: true },
        },
        run: {
          select: {
            issueId: true,
            issue: {
              select: { id: true, identifier: true, creatorActorId: true },
            },
          },
        },
        runtimeBinding: {
          select: {
            machineId: true,
            pid: true,
            harness: true,
            runtimeStatus: true,
            heartbeatAt: true,
            runtimeUpdatedAt: true,
          },
        },
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    })

    if (topLevelExecutions.length > 0) {
      const unresolvedIds = topLevelExecutions
        .filter(
          (exec) =>
            !observedMachineByExecution.has(exec.id) &&
            !exec.runtimeBinding?.machineId
        )
        .map((exec) => exec.id)

      const fallbackMachineByExec = new Map<string, string>()
      if (unresolvedIds.length > 0) {
        const sessionBindings = await prisma.runtimeSessionBinding.findMany({
          where: {
            tenantId,
            executionId: { in: unresolvedIds },
            endedAt: null,
            machineId: { in: visibleMachineIdList },
          },
          select: { executionId: true, machineId: true, boundAt: true },
          orderBy: { boundAt: 'desc' },
        })
        for (const binding of sessionBindings) {
          if (
            binding.executionId &&
            binding.machineId &&
            !fallbackMachineByExec.has(binding.executionId)
          ) {
            fallbackMachineByExec.set(
              binding.executionId,
              canonicalIdOf(binding.machineId)
            )
          }
        }
        const stillUnresolved = unresolvedIds.filter(
          (id) => !fallbackMachineByExec.has(id)
        )
        if (stillUnresolved.length > 0) {
          const claims = await prisma.issueClaim.findMany({
            where: {
              tenantId,
              executionId: { in: stillUnresolved },
              machineId: { in: visibleMachineIdList },
              ...liveClaimWhere,
            },
            select: {
              executionId: true,
              machineId: true,
              lastHeartbeatAt: true,
            },
            orderBy: { lastHeartbeatAt: 'desc' },
          })
          for (const claim of claims) {
            if (
              claim.machineId &&
              !fallbackMachineByExec.has(claim.executionId)
            ) {
              fallbackMachineByExec.set(
                claim.executionId,
                canonicalIdOf(claim.machineId)
              )
            }
          }
        }
      }

      const mappedTopLevel: {
        exec: (typeof topLevelExecutions)[number]
        machineId: string
      }[] = []
      for (const exec of topLevelExecutions) {
        const observedMachine = observedMachineByExecution.get(exec.id)
        const bindingMachine =
          exec.runtimeBinding?.machineId &&
          visibleMachineIds.has(exec.runtimeBinding.machineId)
            ? canonicalIdOf(exec.runtimeBinding.machineId)
            : undefined
        const machineId =
          observedMachine ??
          bindingMachine ??
          fallbackMachineByExec.get(exec.id)
        if (!machineId || !canonicalMachineIds.has(machineId)) continue
        mappedTopLevel.push({ exec, machineId })
      }

      if (mappedTopLevel.length > 0) {
        const runningWorkerIdsByOrch = new Map<string, Set<string>>()
        for (const request of requests) {
          if (!(HOLDING_STATES as readonly string[]).includes(request.state))
            continue
          const set =
            runningWorkerIdsByOrch.get(request.orchestratorId) ??
            new Set<string>()
          set.add(request.key)
          runningWorkerIdsByOrch.set(request.orchestratorId, set)
        }

        const candidateOrchIds = mappedTopLevel.map(({ exec }) => exec.id)
        const childExecutions = await prisma.execution.findMany({
          where: {
            tenantId,
            parentExecutionId: { in: candidateOrchIds },
            finishedAt: null,
            sessionOutcome: null,
            status: 'running',
            run: { status: { notIn: [...TERMINAL_RUN_STATUSES] } },
          },
          select: {
            id: true,
            parentExecutionId: true,
            startedAt: true,
            createdAt: true,
            lastServerActivityAt: true,
            lastSessionUpdateAt: true,
            runtimeBinding: {
              select: {
                machineId: true,
                pid: true,
                runtimeStatus: true,
                heartbeatAt: true,
                runtimeUpdatedAt: true,
              },
            },
          },
        })

        const liveSilenceSeconds = Number(ORPHAN_SILENCE_SECONDS)
        for (const child of childExecutions) {
          if (!child.parentExecutionId || allBoardRequestKeys.has(child.id))
            continue
          const binding = child.runtimeBinding
          if (
            binding?.machineId &&
            !visibleMachineIds.has(binding.machineId)
          )
            continue
          const obsMachine = observedMachineByExecution.get(child.id)
          const childMachineId =
            obsMachine ??
            (binding?.machineId ? canonicalIdOf(binding.machineId) : null)
          const observedPid =
            childMachineId !== null &&
            binding?.pid != null &&
            (observedByMachine.get(childMachineId)?.pids.has(binding.pid) ??
              false)
          const isObserved = obsMachine !== undefined || observedPid
          if (
            !isObserved &&
            binding &&
            TERMINAL_RUNTIME_STATUSES.has(binding.runtimeStatus)
          )
            continue
          const lastBeat = latestOf(
            binding?.heartbeatAt,
            binding?.runtimeUpdatedAt,
            child.lastServerActivityAt,
            child.lastSessionUpdateAt,
            child.startedAt,
            child.createdAt
          )
          const isFresh =
            lastBeat !== null && now - Number(lastBeat) <= liveSilenceSeconds
          if (!isObserved && !isFresh) continue
          const set =
            runningWorkerIdsByOrch.get(child.parentExecutionId) ??
            new Set<string>()
          set.add(child.id)
          runningWorkerIdsByOrch.set(child.parentExecutionId, set)
        }

        for (const { exec, machineId } of mappedTopLevel) {
          const runningWorkers = runningWorkerIdsByOrch.get(exec.id)?.size ?? 0
          const binding = exec.runtimeBinding
          const isObserved =
            observedMachineByExecution.get(exec.id) === machineId ||
            (binding?.pid != null &&
              (observedByMachine.get(machineId)?.pids.has(binding.pid) ??
                false))
          if (
            !isObserved &&
            binding &&
            TERMINAL_RUNTIME_STATUSES.has(binding.runtimeStatus)
          )
            continue
          const lastActivity = latestOf(
            binding?.heartbeatAt,
            binding?.runtimeUpdatedAt,
            exec.lastServerActivityAt,
            exec.lastSessionUpdateAt,
            exec.startedAt,
            exec.createdAt
          )
          const isFresh =
            lastActivity !== null &&
            now - Number(lastActivity) <= liveSilenceSeconds
          if (!isObserved && !isFresh && runningWorkers === 0) continue

          const assignedReal =
            exec.assignedIssue &&
            (exec.assignedIssue as { creatorActorId?: string | null })
              .creatorActorId !== UNPLANNED_ACTOR_ID
              ? exec.assignedIssue
              : null
          const runReal =
            exec.run.issue &&
            (exec.run.issue as { creatorActorId?: string | null })
              .creatorActorId !== UNPLANNED_ACTOR_ID
              ? exec.run.issue
              : null
          const chosenIssue = assignedReal ?? runReal
          const issueId =
            chosenIssue?.id ?? exec.assignedIssueId ?? exec.run.issueId
          const issueIdentifier = chosenIssue?.identifier ?? null
          const startedAt = Number(exec.startedAt ?? exec.createdAt)
          const machineObserved = observedEntriesByMachine.get(machineId) ?? []
          const matchedObserved = machineObserved.find(
            (proc) =>
              proc.executionId === exec.id ||
              (binding?.pid != null && proc.pid === binding.pid)
          )
          if (binding?.pid != null) {
            const pidSet =
              orchestratorPidsByMachine.get(machineId) ?? new Set<number>()
            pidSet.add(binding.pid)
            orchestratorPidsByMachine.set(machineId, pidSet)
          }
          const memoryMb = matchedObserved
            ? bytesToMemoryMb(matchedObserved.rssBytes)
            : null
          const list = orchestratorsByMachine.get(machineId) ?? []
          list.push({
            executionId: exec.id,
            runId: exec.runId,
            issueId,
            issueIdentifier,
            harness: binding?.harness ?? exec.harnessKey ?? null,
            title: exec.sessionTitle ?? null,
            runningWorkers,
            ageSeconds: Math.max(0, now - startedAt),
            ...(memoryMb !== null ? { memoryMb } : {}),
          })
          orchestratorsByMachine.set(machineId, list)
        }
      }
    }
  }

  return {
    machines: machines.map((machine) => {
      const machineRequests = requests.filter(
        (request) => request.machineId === machine.id
      )
      const machineOrchestrators = orchestratorsByMachine.get(machine.id) ?? []
      const orchestratorIds = new Set(
        machineOrchestrators.map((orch) => orch.executionId)
      )
      const representedPids = new Set<number>([
        ...(requestPidsByMachine.get(machine.id) ?? []),
        ...(orchestratorPidsByMachine.get(machine.id) ?? []),
      ])
      const observedProcesses: ExecutionBoardObservedProcess[] = online.has(
        machine.id
      )
        ? (observedEntriesByMachine.get(machine.id) ?? [])
            .filter(
              (proc) =>
                !(proc.executionId &&
                  (orchestratorIds.has(proc.executionId) ||
                    allBoardRequestKeys.has(proc.executionId) ||
                    terminalRequestKeys.has(proc.executionId))) &&
                !representedPids.has(proc.pid)
            )
            .map((proc) => ({
              pid: proc.pid,
              harness: proc.harness,
              cwd: proc.cwd,
              memoryMb: bytesToMemoryMb(proc.rssBytes),
              ageSeconds:
                proc.startedAt !== null ? Math.max(0, now - proc.startedAt) : null,
              account: proc.account,
              executionId: proc.executionId,
              protected: proc.protected,
              protectedReason: proc.protectedReason,
            }))
            .sort(
              (a, b) =>
                (b.memoryMb ?? -1) - (a.memoryMb ?? -1) || a.pid - b.pid
            )
        : []
      return {
        machineId: machine.id,
        label: machine.label,
        online: online.has(machine.id),
        orchestrators: machineOrchestrators,
        observedProcesses,
        requests: machineRequests,
      }
    }),
  }
}

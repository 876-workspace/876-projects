import { scopesOverlap } from '@876/projects/path-claims'
import type {
  AcknowledgeExecutionRequest,
  ClaimExecutionRequest,
  ClaimResult,
  ExecutionBoard,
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

async function serialize(
  tenantId: string,
  items: readonly Item[],
  now: number,
  attemptNumbers?: ReadonlyMap<string, number>,
  offlineMachines?: ReadonlySet<string>
): Promise<ExecutionRequest[]> {
  const issueIds = [...new Set(items.map((item) => item.issueId))]
  const issues = issueIds.length
    ? await prisma.issue.findMany({
        where: { tenantId, id: { in: issueIds } },
        select: { id: true, identifier: true },
      })
    : []
  const identifiers = new Map(issues.map((issue) => [issue.id, issue.identifier]))
  return items.map((item) => {
    const lapsed =
      (HOLDING_STATES as readonly string[]).includes(item.state) &&
      item.state !== 'recovering' &&
      item.leaseExpiresAt !== null &&
      Number(item.leaseExpiresAt) <= now
    const machineOffline =
      item.machineId !== null && (offlineMachines?.has(item.machineId) ?? false)
    const state = lapsed ? 'recovering' : item.state
    const waiting = (WAITING_STATES as readonly string[]).includes(item.state)
    const reasonCode =
      lapsed || state === 'recovering' || (waiting && machineOffline)
        ? 'MACHINE_OFFLINE'
        : item.reasonCode
    return {
      id: item.id,
      key: item.taskId,
      state: state as ExecutionRequest['state'],
      reasonCode: reasonCode as ExecutionRequest['reasonCode'],
      reasonDetail: reasonCode === item.reasonCode ? item.reasonDetail : null,
      machineId: item.machineId,
      orchestratorId: item.parentExecutionId,
      runId: item.runId,
      issueId: item.issueId,
      issueIdentifier: identifiers.get(item.issueId) ?? null,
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
        runId: run.id,
        parentExecutionId: input.parentExecutionId,
        issueId: run.issueId,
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
      runId: run.id,
      taskId: input.key,
      state: inStates(TERMINAL_STATES),
    },
    data: {
      state: 'requested',
      parentExecutionId: input.parentExecutionId,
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
    where: { runId_taskId: { runId: run.id, taskId: input.key } },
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
      await expireAndReconcile(tx, tenantId, machineId, live, now)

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
      const decision = decideClaim({
        waiting,
        occupancy: {
          holding: holding.length,
          unstartedMb: holding
            .filter((row) => row.state === 'reserved' || row.state === 'starting')
            .reduce((sum, row) => sum + (row.memoryMb ?? 0), 0),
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
        if (
          row.state === state &&
          row.reasonCode === wait.code &&
          row.reasonDetail === wait.detail
        )
          continue
        await tx.runDispatchItem.updateMany({
          where: { id: row.id, state: inStates(WAITING_STATES) },
          data: {
            state,
            reasonCode: wait.code,
            reasonDetail: wait.detail,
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
  const serialized = await serialize(
    tenantId,
    rows,
    now,
    outcome.claimedId && outcome.claimedAttempt
      ? new Map([[outcome.claimedId, outcome.claimedAttempt]])
      : undefined
  )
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
  now: number
) {
  await tx.runDispatchItem.updateMany({
    where: {
      tenantId,
      machineId,
      state: inStates(WAITING_STATES),
      expiresAt: { lte: BigInt(now) },
    },
    data: { state: 'expired', reasonCode: null, reasonDetail: null, updatedAt: BigInt(now) },
  })
  // A lease nobody renewed stops counting as held until the machine says
  // what it is really running (any machine's lapsed rows, so the board agrees).
  await tx.runDispatchItem.updateMany({
    where: {
      tenantId,
      state: { in: ['reserved', 'starting', 'running'] },
      leaseExpiresAt: { lte: BigInt(now) },
    },
    data: {
      state: 'recovering',
      reasonCode: 'MACHINE_OFFLINE',
      reasonDetail: 'lease lapsed; waiting for the machine to report its processes',
      updatedAt: BigInt(now),
    },
  })
  const holding = await tx.runDispatchItem.findMany({
    where: { tenantId, machineId, state: inStates(HOLDING_STATES) },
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
      await tx.runDispatchAttempt.updateMany({
        where: attemptWhere,
        data: {
          heartbeatAt: BigInt(now),
          leaseExpiresAt: BigInt(now + RUNNING_LEASE_SECONDS),
          ...(seen.pid ? { workerPid: seen.pid } : {}),
        },
      })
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
  // Reads go through the claim round's own connection: a round that waits on
  // the machine lock must never need a second connection from the pool.
  const other = await tx.issueClaim.findFirst({
    where: {
      tenantId,
      issueId: row.issueId,
      runId: { not: row.runId },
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
        runId: { not: row.runId },
        issueId: { not: row.issueId },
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
  const machines = (
    await prisma.machine.findMany({
      where: { tenantId },
      select: {
        id: true,
        label: true,
        lastHeartbeatAt: true,
        ownerUserId: true,
        visibility: true,
      },
      orderBy: { label: 'asc' },
    })
  ).filter((machine) => canSee(viewer, machine))
  const online = new Set(
    machines
      .filter(
        (machine) =>
          machine.lastHeartbeatAt !== null &&
          now - Number(machine.lastHeartbeatAt) <= MACHINE_ONLINE_SECONDS
      )
      .map((machine) => machine.id)
  )
  const offline = new Set(
    machines.filter((machine) => !online.has(machine.id)).map((machine) => machine.id)
  )
  const items = await prisma.runDispatchItem.findMany({
    where: {
      tenantId,
      machineId: { in: machines.map((machine) => machine.id) },
      state: { notIn: [...TERMINAL_STATES] },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })
  const requests = await serialize(tenantId, items, now, undefined, offline)
  return {
    machines: machines.map((machine) => ({
      machineId: machine.id,
      label: machine.label,
      online: online.has(machine.id),
      requests: requests.filter((request) => request.machineId === machine.id),
    })),
  }
}

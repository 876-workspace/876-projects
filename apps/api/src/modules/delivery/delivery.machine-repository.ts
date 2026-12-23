import type { EnrollMachine, MachineHeartbeat } from '@876/projects/contracts'
import type { CheckoutReport } from '@876/projects/contracts'
import {
  RUNNING_LEASE_SECONDS,
  TERMINAL_STATES,
} from '../execution-requests/execution-request.policy.js'
import { claimsVersion } from '../issue-claims/issue-claim.pathcheck.js'
import { reportUncommitted } from '../issue-claims/issue-claim.uncommitted.js'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import {
  endClosedRunExecutions,
  endOrphanExecutions,
} from './delivery.execution-sweep.js'
import {
  latestTimestamp,
  observedProcessIds,
} from './delivery.machine-identity.js'

import {
  diskColumns, machineInventoryRevision, machineSystemColumns, reconcileHarnessInventory,
} from './delivery.harness-inventory.js'

export async function enrollMachine(input: {
  tenantId: string
  enrollment: EnrollMachine
  tokenHash: string
  presentedHash: string | null
  credentialId: string
  ownerUserId: string | null
  now: bigint
}) {
  const {
    tenantId,
    enrollment,
    tokenHash,
    presentedHash,
    credentialId,
    ownerUserId,
    now,
  } = input
  return prisma.$transaction(async (tx) => {
    // Serialize enrollments per tenant so concurrent re-enrollments of the
    // same OS fingerprint or machine ID cannot race into duplicate rows.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:machine-enroll`}, 0))`
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:${enrollment.machineId}`}, 0))`
    const where = { tenantId_id: { tenantId, id: enrollment.machineId } }
    const existing = await tx.machine.findUnique({ where })
    if (existing?.retiredAt != null) return 'retired' as const
    if (
      existing?.osFingerprint &&
      existing.osFingerprint !== enrollment.facts.osFingerprint
    )
      return 'fingerprint-conflict' as const
    if (existing?.osFingerprint) {
      const credential =
        presentedHash &&
        (await tx.machineEnrollment.findFirst({
          where: {
            tenantId,
            machineId: enrollment.machineId,
            tokenHash: presentedHash,
            revokedAt: null,
          },
        }))
      if (!credential) return 'credential-invalid' as const
    }
    const inventoryAt = machineInventoryRevision(enrollment.facts, existing?.harnessInventoryAt, now)
    const data = {
      ...machineSystemColumns(enrollment.facts),
      ...(!existing?.sampledAt ? diskColumns(enrollment.facts) : {}),
      ...(inventoryAt !== null ? { harnessInventoryAt: inventoryAt } : {}),
      label: enrollment.label,
      role: enrollment.role ?? 'agents',
      osFingerprint: enrollment.facts.osFingerprint,
      facts: enrollment.facts,
      ...(enrollment.facts.t3EnvironmentId !== undefined
        ? { t3EnvironmentId: enrollment.facts.t3EnvironmentId }
        : {}),
      ...(enrollment.facts.t3Version !== undefined
        ? { t3Version: enrollment.facts.t3Version }
        : {}),
      ...(enrollment.facts.t3LinkedEnvironments !== undefined
        ? {
            t3LinkedEnvironments:
              enrollment.facts.t3LinkedEnvironments === null
                ? Prisma.DbNull
                : (enrollment.facts
                    .t3LinkedEnvironments as Prisma.InputJsonValue),
          }
        : {}),
      updatedAt: now,
    }
    // The enrolling person owns the machine. Re-enrollment never takes a machine from its owner,
    // but claims a machine enrolled before ownership existed.
    const ownership = {
      ...(ownerUserId && !existing?.ownerUserId ? { ownerUserId } : {}),
      ...(enrollment.visibility &&
      (!existing?.ownerUserId || existing.ownerUserId === ownerUserId)
        ? { visibility: enrollment.visibility }
        : !existing && !ownerUserId
          ? { visibility: 'organization' }
          : {}),
    }
    await tx.machine.upsert({
      where,
      update: { ...data, ...ownership },
      create: {
        id: enrollment.machineId,
        tenantId,
        ...data,
        ...ownership,
        createdAt: now,
      },
    })
    if (inventoryAt !== null)
      await reconcileHarnessInventory(tx, tenantId, enrollment.machineId, enrollment.facts, inventoryAt)
    if (!existing?.osFingerprint)
      await tx.machineEnrollment.create({
        data: {
          id: credentialId,
          tenantId,
          machineId: enrollment.machineId,
          tokenHash,
          createdAt: now,
        },
      })
    // Retire older rows for this same physical machine (re-enrollment after
    // losing ~/.876/machine-id, or legacy backfilled rows) and fold any open
    // execution requests onto the active machine ID.
    const duplicates = await tx.machine.findMany({
      where: {
        tenantId,
        id: { not: enrollment.machineId },
        retiredAt: null,
        OR: [
          { osFingerprint: enrollment.facts.osFingerprint },
          {
            osFingerprint: null,
            lastHeartbeatAt: null,
            sampledAt: null,
            label: enrollment.label,
          },
        ],
      },
      select: { id: true, ownerUserId: true },
    })
    const supersededIds = duplicates
      .filter(
        (dup) =>
          !ownerUserId || !dup.ownerUserId || dup.ownerUserId === ownerUserId
      )
      .map((dup) => dup.id)
    if (supersededIds.length > 0) {
      await tx.machineEnrollment.updateMany({
        where: {
          tenantId,
          machineId: { in: supersededIds },
          revokedAt: null,
        },
        data: { revokedAt: now },
      })
      await tx.runDispatchItem.updateMany({
        where: {
          tenantId,
          machineId: { in: supersededIds },
          state: { notIn: [...TERMINAL_STATES] },
        },
        data: { machineId: enrollment.machineId, updatedAt: now },
      })
    }
    return 'enrolled' as const
  })
}

export function findMachineCredential(
  tenantId: string,
  machineId: string,
  tokenHash: string
) {
  return prisma.machine.findFirst({
    where: {
      tenantId,
      id: machineId,
      retiredAt: null,
      enrollments: { some: { tenantId, tokenHash, revokedAt: null } },
    },
    select: { osFingerprint: true },
  })
}

export function listMachines(tenantId: string) {
  return prisma.machine.findMany({
    where: { tenantId, retiredAt: null },
    include: {
      enrollments: { select: { revokedAt: true } },
      harnessInstallations: {
        where: { removedAt: null },
        orderBy: [{ harnessKey: 'asc' }, { binary: 'asc' }, { id: 'asc' }],
      },
    },
    orderBy: [{ label: 'asc' }, { id: 'asc' }],
  })
}

/** Every machine with only what identifies it and decides who may see it, for reads that need no heartbeat facts. */
export function listMachineIdentities(tenantId: string) {
  return prisma.machine.findMany({
    where: { tenantId, retiredAt: null },
    select: {
      id: true,
      label: true,
      osFingerprint: true,
      lastHeartbeatAt: true,
      sampledAt: true,
      updatedAt: true,
      createdAt: true,
      ownerUserId: true,
      visibility: true,
      enrollments: { select: { revokedAt: true } },
    },
    orderBy: [{ label: 'asc' }, { id: 'asc' }],
  })
}

/** The usage ledger: one row per account, bucket and window, whichever machine read it. */
export function listLimitSnapshots(tenantId: string) {
  return prisma.agentLimitSnapshot.findMany({
    where: { tenantId },
    orderBy: [
      { harnessKey: 'asc' },
      { accountRef: 'asc' },
      { bucket: 'asc' },
      { windowKind: 'asc' },
    ],
  })
}

export function findMachineById(tenantId: string, machineId: string) {
  return prisma.machine.findUnique({
    where: { tenantId_id: { tenantId, id: machineId } },
  })
}

export async function hasActiveMachineEnrollment(
  tenantId: string,
  machineId: string
) {
  const row = await prisma.machineEnrollment.findFirst({
    where: { tenantId, machineId, revokedAt: null },
    select: { id: true },
  })
  return Boolean(row)
}

export async function recordMachineHeartbeat(
  tenantId: string,
  machineId: string,
  body: MachineHeartbeat,
  now: bigint
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:${machineId}`}, 0))`
    const where = { tenantId_id: { tenantId, id: machineId } }
    const machine = await tx.machine.findUnique({ where })
    if (!machine || machine.retiredAt != null) return null
    // Empty repeats never replace observations. The previous heartbeat remains
    // fresh enough to cover the existing dispatch lease and cleanup interval.
    if (
      machine.lastHeartbeatAt != null &&
      machine.lastHeartbeatAt > now - 10n &&
      Object.values(body).every((value) => value === undefined)
    )
      return machine
    const newer =
      body.snapshot &&
      (!machine.sampledAt ||
        BigInt(body.snapshot.sampledAt) > machine.sampledAt)
    const sampledAt = body.sampledAt ?? body.snapshot?.sampledAt
    const newerInventory =
      body.inventories &&
      (!machine.inventories ||
        body.inventories.refreshedAt >=
          (machine.inventories as { refreshedAt: number }).refreshedAt)
    const inventoryAt = machineInventoryRevision(body.facts, machine.harnessInventoryAt, now)
    const nextT3EnvironmentId =
      body.t3EnvironmentId !== undefined
        ? body.t3EnvironmentId
        : body.facts?.t3EnvironmentId
    const nextT3Version =
      body.t3Version !== undefined ? body.t3Version : body.facts?.t3Version
    const nextT3LinkedEnvironments =
      body.t3LinkedEnvironments !== undefined
        ? body.t3LinkedEnvironments
        : body.facts?.t3LinkedEnvironments

    const updated = await tx.machine.update({
      where,
      data: {
        lastHeartbeatAt: now,
        updatedAt: now,
        ...(newer
          ? {
              snapshot: body.snapshot as Prisma.InputJsonValue,
              sampledAt: BigInt(body.snapshot!.sampledAt),
            }
          : {}),
        ...(sampledAt !== undefined &&
        (!machine.sampledAt || BigInt(sampledAt) > machine.sampledAt)
          ? { sampledAt: BigInt(sampledAt) }
          : {}),
        ...(body.facts ? { facts: body.facts, ...machineSystemColumns(body.facts) } : {}),
        ...(newer ? diskColumns(body.snapshot!) : !machine.sampledAt && body.facts ? diskColumns(body.facts) : {}),
        ...(inventoryAt !== null ? { harnessInventoryAt: inventoryAt } : {}),
        ...(nextT3EnvironmentId !== undefined
          ? { t3EnvironmentId: nextT3EnvironmentId }
          : {}),
        ...(nextT3Version !== undefined ? { t3Version: nextT3Version } : {}),
        ...(nextT3LinkedEnvironments !== undefined
          ? {
              t3LinkedEnvironments:
                nextT3LinkedEnvironments === null
                  ? Prisma.DbNull
                  : (nextT3LinkedEnvironments as Prisma.InputJsonValue),
            }
          : {}),
        ...(body.processes
          ? { observedProcesses: body.processes as Prisma.InputJsonValue }
          : {}),
        ...(body.stopCandidates
          ? { stopCandidates: body.stopCandidates as Prisma.InputJsonValue }
          : {}),
        ...(body.heavyStats
          ? { heavyStats: body.heavyStats as Prisma.InputJsonValue }
          : {}),
        ...(newerInventory
          ? { inventories: body.inventories as Prisma.InputJsonValue }
          : {}),
      },
    })
    if (inventoryAt !== null && body.facts)
      await reconcileHarnessInventory(tx, tenantId, machineId, body.facts, inventoryAt)
    // A machine heartbeat confirms the machine is online; promote started
    // requests out of queued/reserved and renew active execution-request leases
    // for workers confirmed alive on this machine.
    const openItems = await tx.runDispatchItem.findMany({
      where: {
        tenantId,
        machineId,
        state: { notIn: [...TERMINAL_STATES] },
      },
      select: { id: true, taskId: true, state: true },
    })
    if (openItems.length > 0) {
      const observed = observedProcessIds(updated?.observedProcesses)
      const freshCutoff = now - BigInt(RUNNING_LEASE_SECONDS)
      const activeBindings = await tx.executionRuntimeBinding.findMany({
        where: {
          tenantId,
          executionId: { in: openItems.map((item) => item.taskId) },
          runtimeStatus: { in: ['starting', 'connected', 'running'] },
        },
        select: {
          executionId: true,
          machineId: true,
          pid: true,
          heartbeatAt: true,
          runtimeUpdatedAt: true,
          runtimeStatus: true,
        },
      })
      const liveExecutionIds = new Set<string>(observed.executionIds)
      for (const binding of activeBindings) {
        const lastBeat = latestTimestamp(
          binding.heartbeatAt,
          binding.runtimeUpdatedAt
        )
        const onThisMachine =
          binding.machineId === null || binding.machineId === machineId
        if (
          (onThisMachine && lastBeat !== null && lastBeat > freshCutoff) ||
          (binding.pid !== null && observed.pids.has(binding.pid))
        ) {
          liveExecutionIds.add(binding.executionId)
        }
      }
      const aliveIds = openItems
        .filter((item) => liveExecutionIds.has(item.taskId))
        .map((item) => item.id)
      if (aliveIds.length > 0) {
        const leaseExpiresAt = now + BigInt(RUNNING_LEASE_SECONDS)
        await tx.runDispatchItem.updateMany({
          where: { id: { in: aliveIds } },
          data: {
            state: 'running',
            reasonCode: null,
            reasonDetail: null,
            leaseExpiresAt,
            updatedAt: now,
          },
        })
        await tx.runDispatchAttempt.updateMany({
          where: { tenantId, itemId: { in: aliveIds }, finishedAt: null },
          data: { heartbeatAt: now, leaseExpiresAt },
        })
      }
    }
    // Include this heartbeat's observations in the tenant-wide cleanup cycle.
    await endClosedRunExecutions(tx, tenantId, now)
    await endOrphanExecutions(tx, tenantId, now)
    return updated
  })
}

export function setMachineDraining(
  tenantId: string,
  id: string,
  draining: boolean,
  now: bigint
) {
  return prisma.machine.update({
    where: { tenantId_id: { tenantId, id } },
    data: { draining, updatedAt: now },
  })
}

/** Retiring preserves the machine and its historical execution bindings. */
export async function retireMachine(tenantId: string, target: string, now: bigint) {
  return prisma.$transaction(async (tx) => {
    const matches = await tx.machine.findMany({
      where: { tenantId, OR: [{ id: target }, { label: target }] },
      select: { id: true },
    })
    const exact = matches.find((machine) => machine.id === target)
    const candidates = exact ? [exact] : matches
    if (candidates.length === 0) return 'not-found' as const
    if (candidates.length > 1) return 'ambiguous' as const
    const machineId = candidates[0]!.id
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:${machineId}`}, 0))`
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`execution-request:${tenantId}:${machineId}`}, 0))`
    await tx.machine.updateMany({
      where: { tenantId, id: machineId, retiredAt: null },
      data: { retiredAt: now, draining: true, updatedAt: now },
    })
    await tx.machineEnrollment.updateMany({
      where: { tenantId, machineId, revokedAt: null },
      data: { revokedAt: now },
    })
    await tx.accountCollectionLease.deleteMany({
      where: { tenantId, holderMachineId: machineId },
    })
    return 'retired' as const
  })
}

export function revokeMachine(
  tenantId: string,
  machineId: string,
  now: bigint
) {
  return prisma.machineEnrollment.updateMany({
    where: { tenantId, machineId, revokedAt: null },
    data: { revokedAt: now },
  })
}

export const ACTIVE_BINDING_STATUSES = ['starting', 'connected', 'running']

/**
 * Bindings still marked running on a machine, for the fleet agents section.
 * The service splits them into live and stuck by heartbeat and by the
 * machine's own process scan.
 */
export function listActiveBindings(tenantId: string) {
  return prisma.executionRuntimeBinding.findMany({
    where: {
      tenantId,
      machineId: { not: null },
      runtimeStatus: { in: ACTIVE_BINDING_STATUSES },
    },
    select: {
      executionId: true,
      machineId: true,
      provider: true,
      authority: true,
      harness: true,
      model: true,
      account: true,
      pid: true,
      threadRef: true,
      runRef: true,
      runtimeStatus: true,
      heartbeatAt: true,
      runtimeUpdatedAt: true,
      execution: {
        select: {
          runId: true,
          startedAt: true,
          createdAt: true,
          finishedAt: true,
          sessionTitle: true,
          sessionActivityTitle: true,
        },
      },
    },
  })
}

/**
 * Marks the given bindings lost, re-checking in the write that each is still
 * marked running and silent since `cutoff`, so a binding that heartbeats in
 * between is left alone.
 */
export async function markBindingsLost(
  tenantId: string,
  executionIds: string[],
  cutoff: bigint,
  now: bigint,
  terminationReason: string
): Promise<number> {
  if (executionIds.length === 0) return 0
  const result = await prisma.executionRuntimeBinding.updateMany({
    where: {
      tenantId,
      executionId: { in: executionIds },
      runtimeStatus: { in: ACTIVE_BINDING_STATUSES },
      OR: [
        { heartbeatAt: { lte: cutoff } },
        { heartbeatAt: null, runtimeUpdatedAt: { lte: cutoff } },
        { heartbeatAt: null, runtimeUpdatedAt: null },
      ],
    },
    data: { runtimeStatus: 'lost', runtimeUpdatedAt: now, terminationReason },
  })
  return result.count
}

/** T3-backed bindings on a machine whose Execution was accepted and whose warm thread is not yet stopped. */
export function listAcceptedT3Bindings(tenantId: string, machineId: string) {
  return prisma.executionRuntimeBinding.findMany({
    where: {
      tenantId,
      machineId,
      threadRef: { not: null },
      runtimeStatus: {
        in: ['pending', 'starting', 'connected', 'running', 'exited'],
      },
      execution: { accepted: true },
    },
    select: {
      executionId: true,
      provider: true,
      harness: true,
      threadRef: true,
      runRef: true,
      metadata: true,
    },
  })
}

/** The Runs and open state of the Executions that observed processes name. */
export function listExecutionsByIds(tenantId: string, ids: string[]) {
  return prisma.execution.findMany({
    where: { tenantId, id: { in: ids } },
    select: {
      id: true,
      runId: true,
      finishedAt: true,
      sessionTitle: true,
      sessionActivityTitle: true,
    },
  })
}

/** Commands not yet answered by a report; marks them delivered. */
export async function takePendingCommands(
  tenantId: string,
  machineId: string,
  now: bigint
) {
  const rows = await prisma.machineCommand.findMany({
    where: { tenantId, machineId, completedAt: null },
    orderBy: { requestedAt: 'asc' },
    take: 20,
  })
  const fresh = rows.filter((row) => row.deliveredAt === null)
  if (fresh.length)
    await prisma.machineCommand.updateMany({
      where: { tenantId, id: { in: fresh.map((row) => row.id) } },
      data: { deliveredAt: now },
    })
  return rows
}

export function createMachineCommand(data: {
  id: string
  tenantId: string
  machineId: string
  kind: 'cleanup' | 'stop'
  runId: string | null
  pid: number | null
  startTime: string | null
  requestedBy: string
  requestedAt: bigint
}) {
  return prisma.machineCommand.create({ data })
}

/** Stores the latest report on the machine and completes the command it answers. */
export function recordCleanupReport(
  tenantId: string,
  machineId: string,
  report: Prisma.InputJsonObject,
  commandId: string | null,
  now: bigint
) {
  return prisma.$transaction(async (tx) => {
    await tx.machine.update({
      where: { tenantId_id: { tenantId, id: machineId } },
      data: { cleanupReport: report, updatedAt: now },
    })
    if (!commandId) return true
    const done = await tx.machineCommand.updateMany({
      where: { tenantId, machineId, id: commandId, completedAt: null },
      data: { completedAt: now, result: report },
    })
    return done.count > 0
  })
}

/** Machines that hosted any Execution of a Run. */
export async function listRunMachineIds(tenantId: string, runId: string) {
  const rows = await prisma.executionRuntimeBinding.findMany({
    where: { tenantId, machineId: { not: null }, execution: { runId } },
    select: { machineId: true },
    distinct: ['machineId'],
  })
  return rows.flatMap((row) => row.machineId ?? [])
}

/**
 * Replaces the uncommitted paths this machine's checkouts report. Only the
 * organization's registered repositories are kept.
 */
export async function recordCheckouts(
  tenantId: string,
  machineId: string,
  checkouts: readonly CheckoutReport[],
  now: bigint
) {
  return prisma.$transaction(async (tx) => {
    const registered = await tx.repository.findMany({
      where: { tenantId },
      select: { url: true },
    })
    return reportUncommitted(tx, {
      tenantId,
      machineId,
      checkouts,
      registeredRepositories: registered.map((row) => row.url),
      timestamp: now,
    })
  })
}

/** The change marker the heartbeat response carries for the daemon's path index. */
export async function readClaimsVersion(tenantId: string) {
  return prisma.$transaction((tx) => claimsVersion(tx, tenantId))
}

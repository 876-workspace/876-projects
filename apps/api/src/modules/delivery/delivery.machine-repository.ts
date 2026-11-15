import type { EnrollMachine, MachineHeartbeat } from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

export async function enrollMachine(input: {
  tenantId: string
  enrollment: EnrollMachine
  tokenHash: string
  presentedHash: string | null
  credentialId: string
  now: bigint
}) {
  const { tenantId, enrollment, tokenHash, presentedHash, credentialId, now } =
    input
  return prisma.$transaction(async (tx) => {
    // Serialize first enrollment as well as re-enrollment of an existing ID.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:${enrollment.machineId}`}, 0))`
    const where = { tenantId_id: { tenantId, id: enrollment.machineId } }
    const existing = await tx.machine.findUnique({ where })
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
    const data = {
      label: enrollment.label,
      role: enrollment.role ?? 'agents',
      osFingerprint: enrollment.facts.osFingerprint,
      facts: enrollment.facts,
      updatedAt: now,
    }
    await tx.machine.upsert({
      where,
      update: data,
      create: { id: enrollment.machineId, tenantId, ...data, createdAt: now },
    })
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
    return 'enrolled' as const
  })
}

export function findMachineCredential(
  tenantId: string,
  machineId: string,
  tokenHash: string
) {
  return prisma.machineEnrollment.findFirst({
    where: { tenantId, machineId, tokenHash, revokedAt: null },
  })
}

export function listMachines(tenantId: string) {
  return prisma.machine.findMany({
    where: { tenantId },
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
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:${machineId}`}, 0))`
    const where = { tenantId_id: { tenantId, id: machineId } }
    const machine = await tx.machine.findUnique({ where })
    if (!machine) return null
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
    return tx.machine.update({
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
        ...(body.facts ? { facts: body.facts } : {}),
        ...(body.processes
          ? { observedProcesses: body.processes as Prisma.InputJsonValue }
          : {}),
        ...(newerInventory
          ? { inventories: body.inventories as Prisma.InputJsonValue }
          : {}),
      },
    })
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

/** Bindings of processes that are alive on a machine, for the fleet agents section. */
export function listActiveBindings(tenantId: string) {
  return prisma.executionRuntimeBinding.findMany({
    where: {
      tenantId,
      machineId: { not: null },
      runtimeStatus: { in: ['starting', 'connected', 'running'] },
    },
    select: {
      executionId: true,
      machineId: true,
      authority: true,
      harness: true,
      model: true,
      account: true,
      pid: true,
      runtimeStatus: true,
      execution: {
        select: { runId: true, startedAt: true, createdAt: true },
      },
    },
  })
}

/** The Runs and open state of the Executions that observed processes name. */
export function listExecutionsByIds(tenantId: string, ids: string[]) {
  return prisma.execution.findMany({
    where: { tenantId, id: { in: ids } },
    select: { id: true, runId: true, finishedAt: true },
  })
}

import { machineInventoryReportSchema } from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

const ACCOUNT_MODEL_REPORT_MAX_AGE_SECONDS = 24 * 3600

export type AccountRow = Prisma.AccountGetPayload<Record<string, never>>
export type AccountInstanceRow = Prisma.AccountInstanceGetPayload<
  Record<string, never>
>
export type AccountWithInstancesRow = Prisma.AccountGetPayload<{
  include: { instances: true }
}>

export type UpsertAccountParams = {
  id: string
  tenantId: string
  accountRef: string
  ownerUserId?: string | null
  visibility?: string
  providerKey: string
  label: string
  displayName?: string | null
  kind: string
  planId?: string | null
  planLabel?: string | null
  status?: string
  renewsAt?: bigint | null
  renew?: string | null
  notes?: string | null
  now: bigint
}

export async function upsertAccount(
  params: UpsertAccountParams
): Promise<AccountRow> {
  return prisma.account.upsert({
    where: {
      tenantId_accountRef: {
        tenantId: params.tenantId,
        accountRef: params.accountRef,
      },
    },
    create: {
      id: params.id,
      tenantId: params.tenantId,
      accountRef: params.accountRef,
      ownerUserId: params.ownerUserId ?? null,
      visibility:
        params.visibility ?? (params.ownerUserId ? 'private' : 'organization'),
      providerKey: params.providerKey,
      label: params.label,
      displayName: params.displayName ?? null,
      kind: params.kind,
      planId: params.planId ?? null,
      planLabel: params.planLabel ?? null,
      status: params.status ?? 'active',
      renewsAt: params.renewsAt ?? null,
      renew: params.renew ?? null,
      notes: params.notes ?? null,
      createdAt: params.now,
      updatedAt: params.now,
    },
    update: {
      ...(params.ownerUserId !== undefined
        ? { ownerUserId: params.ownerUserId }
        : {}),
      ...(params.visibility !== undefined
        ? { visibility: params.visibility }
        : {}),
      providerKey: params.providerKey,
      label: params.label,
      ...(params.displayName !== undefined
        ? { displayName: params.displayName }
        : {}),
      kind: params.kind,
      ...(params.planId !== undefined ? { planId: params.planId } : {}),
      ...(params.planLabel !== undefined
        ? { planLabel: params.planLabel }
        : {}),
      ...(params.status !== undefined ? { status: params.status } : {}),
      ...(params.renewsAt !== undefined ? { renewsAt: params.renewsAt } : {}),
      ...(params.renew !== undefined ? { renew: params.renew } : {}),
      ...(params.notes !== undefined ? { notes: params.notes } : {}),
      updatedAt: params.now,
    },
  })
}

export async function listAccounts(
  tenantId: string,
  filters?: {
    providerKey?: string
    kind?: string
    visibility?: string
    status?: string
  }
): Promise<AccountWithInstancesRow[]> {
  return prisma.account.findMany({
    where: {
      tenantId,
      ...(filters?.providerKey ? { providerKey: filters.providerKey } : {}),
      ...(filters?.kind ? { kind: filters.kind } : {}),
      ...(filters?.visibility ? { visibility: filters.visibility } : {}),
      ...(filters?.status ? { status: filters.status } : {}),
    },
    include: {
      instances: {
        where: { machine: { retiredAt: null } },
        orderBy: { createdAt: 'asc' },
      },
    },
    orderBy: { createdAt: 'asc' },
  })
}

export async function listAccountsByRefs(
  tenantId: string,
  accountRefs: string[]
): Promise<AccountRow[]> {
  if (accountRefs.length === 0) return []
  return prisma.account.findMany({
    where: {
      tenantId,
      accountRef: { in: accountRefs },
    },
  })
}

export async function findAccountByRef(
  tenantId: string,
  accountRef: string
): Promise<AccountWithInstancesRow | null> {
  return prisma.account.findUnique({
    where: {
      tenantId_accountRef: { tenantId, accountRef },
    },
    include: {
      instances: {
        where: { machine: { retiredAt: null } },
        orderBy: { createdAt: 'asc' },
      },
    },
  })
}

export async function listReportedAccountModels(
  account: AccountWithInstancesRow,
  now: number
): Promise<string[]> {
  if (!account.instances.length) return []
  const machines = await prisma.machine.findMany({
    where: {
      tenantId: account.tenantId,
      retiredAt: null,
      id: { in: account.instances.map(({ machineId }) => machineId) },
      ...(account.ownerUserId ? { ownerUserId: account.ownerUserId } : {}),
    },
    select: { id: true, inventories: true },
  })
  const models = new Set<string>()
  for (const machine of machines) {
    const inventory = machineInventoryReportSchema.safeParse(
      machine.inventories
    ).data
    if (
      !inventory ||
      now - inventory.refreshedAt >= ACCOUNT_MODEL_REPORT_MAX_AGE_SECONDS
    )
      continue
    for (const report of inventory.accountModels ?? []) {
      if (
        report.accountRef !== account.accountRef ||
        !account.instances.some(
          ({ machineId, harnessKey }) =>
            machineId === machine.id && harnessKey === report.harnessKey
        )
      )
        continue
      for (const model of report.models) models.add(model)
    }
  }
  return [...models].sort()
}

export type UpdateAccountParams = {
  ownerUserId?: string | null
  visibility?: string
  label?: string
  displayName?: string | null
  kind?: string
  planId?: string | null
  planLabel?: string | null
  trainsOnInputs?: boolean | null
  zeroRetention?: boolean | null
  status?: string
  renewsAt?: bigint | null
  renew?: string | null
  notes?: string | null
  keepAlive?: Prisma.InputJsonValue
  now: bigint
}

export async function updateAccountByRef(
  tenantId: string,
  accountRef: string,
  params: UpdateAccountParams
): Promise<AccountRow | null> {
  const existing = await prisma.account.findUnique({
    where: { tenantId_accountRef: { tenantId, accountRef } },
    select: { id: true },
  })
  if (!existing) return null
  return prisma.account.update({
    where: { id: existing.id },
    data: {
      ...(params.ownerUserId !== undefined
        ? { ownerUserId: params.ownerUserId }
        : {}),
      ...(params.visibility !== undefined
        ? { visibility: params.visibility }
        : {}),
      ...(params.label !== undefined ? { label: params.label } : {}),
      ...(params.displayName !== undefined
        ? { displayName: params.displayName }
        : {}),
      ...(params.kind !== undefined ? { kind: params.kind } : {}),
      ...(params.planId !== undefined ? { planId: params.planId } : {}),
      ...(params.planLabel !== undefined
        ? { planLabel: params.planLabel }
        : {}),
      ...(params.trainsOnInputs !== undefined
        ? { trainsOnInputs: params.trainsOnInputs }
        : {}),
      ...(params.zeroRetention !== undefined
        ? { zeroRetention: params.zeroRetention }
        : {}),
      ...(params.status !== undefined ? { status: params.status } : {}),
      ...(params.renewsAt !== undefined ? { renewsAt: params.renewsAt } : {}),
      ...(params.renew !== undefined ? { renew: params.renew } : {}),
      ...(params.notes !== undefined ? { notes: params.notes } : {}),
      ...(params.keepAlive !== undefined
        ? { keepAlive: params.keepAlive }
        : {}),
      updatedAt: params.now,
    },
  })
}

export type UpsertAccountInstanceParams = {
  id: string
  tenantId: string
  accountRef: string
  machineId: string
  harnessKey: string
  configLocation: string
  t3InstanceId?: string | null
  lastSeenAt?: bigint | null
  now: bigint
}

export type UpsertAccountInstanceResult =
  | { kind: 'ok'; instance: AccountInstanceRow; accountRef: string }
  | { kind: 'account-not-found' }
  | { kind: 'machine-not-found' }

export async function upsertAccountInstance(
  params: UpsertAccountInstanceParams
): Promise<UpsertAccountInstanceResult> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${params.tenantId}:${params.machineId}`}, 0))`
    const account = await tx.account.findUnique({
      where: {
        tenantId_accountRef: {
          tenantId: params.tenantId,
          accountRef: params.accountRef,
        },
      },
      select: { id: true, accountRef: true, ownerUserId: true },
    })
    if (!account) return { kind: 'account-not-found' }

    const machine = await tx.machine.findUnique({
      where: { tenantId_id: { tenantId: params.tenantId, id: params.machineId }, retiredAt: null },
      select: { id: true, ownerUserId: true },
    })
    if (!machine) return { kind: 'machine-not-found' }
    // An account first seen on a person's machine belongs to that person (D04); it stays private.
    if (!account.ownerUserId && machine.ownerUserId)
      await tx.account.updateMany({
        where: { id: account.id, tenantId: params.tenantId, ownerUserId: null },
        data: { ownerUserId: machine.ownerUserId, updatedAt: params.now },
      })

    const candidates = await tx.harnessInstallation.findMany({
      where: { tenantId: params.tenantId, machineId: params.machineId, harnessKey: params.harnessKey, removedAt: null },
      select: { id: true }, take: 2,
    })
    const harnessInstallationId = candidates.length === 1 ? candidates[0]!.id : null
    const instance = await tx.accountInstance.upsert({
      where: {
        tenantId_machineId_harnessKey_configLocation: {
          tenantId: params.tenantId,
          machineId: params.machineId,
          harnessKey: params.harnessKey,
          configLocation: params.configLocation,
        },
      },
      create: {
        id: params.id,
        tenantId: params.tenantId,
        accountId: account.id,
        machineId: params.machineId,
        harnessKey: params.harnessKey,
        configLocation: params.configLocation,
        harnessInstallationId,
        t3InstanceId: params.t3InstanceId ?? null,
        lastSeenAt: params.lastSeenAt ?? params.now,
        createdAt: params.now,
        updatedAt: params.now,
      },
      update: {
        accountId: account.id,
        harnessInstallationId,
        ...(params.t3InstanceId !== undefined
          ? { t3InstanceId: params.t3InstanceId }
          : {}),
        lastSeenAt: params.lastSeenAt ?? params.now,
        updatedAt: params.now,
      },
    })

    return { kind: 'ok', instance, accountRef: account.accountRef }
  })
}

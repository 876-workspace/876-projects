import type {
  Account,
  AccountInstance,
  AccountList,
  AccountWithInstances,
  ListAccountsQuery,
  UpdateAccountInput,
  UpsertAccountInput,
  UpsertAccountInstanceInput,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as repository from './delivery.accounts-repository.js'
import { canSee, type FleetViewer } from './delivery.fleet-access.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'

export function serializeAccountInstance(
  row: repository.AccountInstanceRow,
  accountRef: string
): AccountInstance {
  return {
    id: row.id,
    accountId: row.accountId,
    accountRef,
    machineId: row.machineId,
    harnessKey: row.harnessKey,
    configLocation: row.configLocation,
    t3InstanceId: row.t3InstanceId,
    lastSeenAt: nullableFromDbUnixSeconds(row.lastSeenAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeAccount(row: repository.AccountRow): Account {
  return {
    id: row.id,
    accountRef: row.accountRef,
    ownerUserId: row.ownerUserId,
    visibility: row.visibility as Account['visibility'],
    providerKey: row.providerKey,
    label: row.label,
    displayName: row.displayName,
    kind: row.kind as Account['kind'],
    planId: row.planId,
    planLabel: row.planLabel,
    trainsOnInputs: row.trainsOnInputs,
    zeroRetention: row.zeroRetention,
    status: row.status as Account['status'],
    renewsAt: nullableFromDbUnixSeconds(row.renewsAt),
    renew: row.renew,
    notes: row.notes,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeAccountWithInstances(
  row: repository.AccountWithInstancesRow
): AccountWithInstances {
  return {
    ...serializeAccount(row),
    instances: row.instances.map((instance) =>
      serializeAccountInstance(instance, row.accountRef)
    ),
  }
}

function nullableTimestamp(
  value: number | null | undefined
): bigint | null | undefined {
  if (value === undefined) return undefined
  return value === null ? null : toDbUnixSeconds(value)
}

export async function upsertAccount(
  organizationId: string,
  input: UpsertAccountInput
): Promise<ServiceResult<Account>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  if (input.displayName) {
    const existing = await repository.findAccountByRef(tenant.data.id, input.accountRef)
    if (!existing?.ownerUserId) {
      return { data: null, error: getError('projects/forbidden') }
    }
  }
  const row = await repository.upsertAccount({
    id: generateId('account'),
    tenantId: tenant.data.id,
    accountRef: input.accountRef,
    ...(input.ownerUserId !== undefined
      ? { ownerUserId: input.ownerUserId }
      : {}),
    ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
    providerKey: input.providerKey,
    label: input.label,
    ...(input.displayName !== undefined
      ? { displayName: input.displayName }
      : {}),
    kind: input.kind,
    ...(input.planId !== undefined ? { planId: input.planId } : {}),
    ...(input.planLabel !== undefined ? { planLabel: input.planLabel } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.renewsAt !== undefined
      ? { renewsAt: nullableTimestamp(input.renewsAt) }
      : {}),
    ...(input.renew !== undefined ? { renew: input.renew } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    now: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: serializeAccount(row), error: null }
}

export async function listAccounts(
  organizationId: string,
  query: ListAccountsQuery = {},
  viewer?: FleetViewer
): Promise<ServiceResult<AccountList>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const rows = (await repository.listAccounts(tenant.data.id, query)).filter(
    (row) => canSee(viewer, row, 'fleet')
  )
  return {
    data: {
      accounts: rows.map(serializeAccountWithInstances),
    },
    error: null,
  }
}

export async function retrieveAccount(
  organizationId: string,
  accountRef: string,
  viewer?: FleetViewer
): Promise<ServiceResult<AccountWithInstances>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const row = await repository.findAccountByRef(tenant.data.id, accountRef)
  // Another user's private account is reported as absent, not as forbidden.
  if (!row || !canSee(viewer, row, 'fleet'))
    return { data: null, error: getError('projects/account-not-found') }
  return { data: serializeAccountWithInstances(row), error: null }
}

export async function updateAccount(
  organizationId: string,
  accountRef: string,
  input: UpdateAccountInput
): Promise<ServiceResult<Account>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  if (input.trainsOnInputs !== undefined || input.zeroRetention !== undefined) {
    const existing = await repository.findAccountByRef(
      tenant.data.id,
      accountRef
    )
    if (!existing)
      return { data: null, error: getError('projects/account-not-found') }
    // Only an Account's owner states how its provider treats the inputs.
    if (existing.ownerUserId && existing.ownerUserId !== input.actorUserId)
      return { data: null, error: getError('projects/forbidden') }
  }
  const row = await repository.updateAccountByRef(tenant.data.id, accountRef, {
    ...(input.ownerUserId !== undefined
      ? { ownerUserId: input.ownerUserId }
      : {}),
    ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
    ...(input.label !== undefined ? { label: input.label } : {}),
    ...(input.displayName !== undefined
      ? { displayName: input.displayName }
      : {}),
    ...(input.kind !== undefined ? { kind: input.kind } : {}),
    ...(input.planId !== undefined ? { planId: input.planId } : {}),
    ...(input.planLabel !== undefined ? { planLabel: input.planLabel } : {}),
    ...(input.trainsOnInputs !== undefined
      ? { trainsOnInputs: input.trainsOnInputs }
      : {}),
    ...(input.zeroRetention !== undefined
      ? { zeroRetention: input.zeroRetention }
      : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.renewsAt !== undefined
      ? { renewsAt: nullableTimestamp(input.renewsAt) }
      : {}),
    ...(input.renew !== undefined ? { renew: input.renew } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    now: toDbUnixSeconds(nowUnixSeconds()),
  })
  if (!row) return { data: null, error: getError('projects/account-not-found') }
  return { data: serializeAccount(row), error: null }
}

export async function upsertAccountInstance(
  organizationId: string,
  input: UpsertAccountInstanceInput
): Promise<ServiceResult<AccountInstance>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const result = await repository.upsertAccountInstance({
    id: generateId('accountInstance'),
    tenantId: tenant.data.id,
    accountRef: input.accountRef,
    machineId: input.machineId,
    harnessKey: input.harnessKey,
    configLocation: input.configLocation,
    ...(input.t3InstanceId !== undefined
      ? { t3InstanceId: input.t3InstanceId }
      : {}),
    ...(input.lastSeenAt !== undefined
      ? { lastSeenAt: nullableTimestamp(input.lastSeenAt) }
      : {}),
    now: toDbUnixSeconds(nowUnixSeconds()),
  })
  if (result.kind === 'account-not-found') {
    return { data: null, error: getError('projects/account-not-found') }
  }
  if (result.kind === 'machine-not-found') {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: 'Machine not found.',
      }),
    }
  }
  return {
    data: serializeAccountInstance(result.instance, result.accountRef),
    error: null,
  }
}

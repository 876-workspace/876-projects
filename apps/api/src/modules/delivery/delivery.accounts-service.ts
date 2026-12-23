import {
  DEFAULT_KEEP_ALIVE_SETTINGS,
  keepAliveSettingsSchema,
  type Account,
  type AccountInstance,
  type AccountKeepAliveResult,
  type AccountList,
  type AccountWithInstances,
  type KeepAliveSettings,
  type ListAccountsQuery,
  type UpdateAccountInput,
  type UpsertAccountInput,
  type UpsertAccountInstanceInput,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { resolveAccountPlan } from './delivery.account-plan.js'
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
    harnessInstallationId: row.harnessInstallationId ?? null,
    lastSeenAt: nullableFromDbUnixSeconds(row.lastSeenAt),
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

function readKeepAlive(value: unknown): KeepAliveSettings {
  const parsed = keepAliveSettingsSchema.safeParse(value)
  return parsed.success ? parsed.data : DEFAULT_KEEP_ALIVE_SETTINGS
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
    keepAlive: readKeepAlive(row.keepAlive),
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

/**
 * The catalogue plan a reported label stands for, or `undefined` to leave the
 * stored plan alone. A stored plan that its own stored label does not lead to
 * was chosen by a person, so a newly reported label never replaces it.
 */
async function planIdForReportedLabel(
  existing: repository.AccountRow | null,
  providerKey: string,
  planLabel: string
): Promise<string | null | undefined> {
  if (existing?.planId) {
    const fromStoredLabel = await resolveAccountPlan({
      providerKey: existing.providerKey,
      planLabel: existing.planLabel,
    })
    if (fromStoredLabel?.id !== existing.planId) return undefined
  }
  return (await resolveAccountPlan({ providerKey, planLabel }))?.id ?? null
}

export async function upsertAccount(
  organizationId: string,
  input: UpsertAccountInput,
  actorUserId?: string | null
): Promise<ServiceResult<Account>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  let clearDisplayName = false
  if (input.displayName !== undefined) {
    const existing = await repository.findAccountByRef(
      tenant.data.id,
      input.accountRef
    )
    if (input.displayName === null) {
      // A name is cleared on an owned account, and by the owner when the caller is a user; anyone else leaves it as it is.
      clearDisplayName = Boolean(
        existing?.ownerUserId &&
        (!actorUserId || existing.ownerUserId === actorUserId)
      )
    } else if (
      !existing?.ownerUserId ||
      (actorUserId && existing.ownerUserId !== actorUserId)
    ) {
      return { data: null, error: getError('projects/forbidden') }
    }
  }
  const planId =
    input.planId !== undefined
      ? input.planId
      : typeof input.planLabel === 'string'
        ? await planIdForReportedLabel(
            await repository.findAccountByRef(tenant.data.id, input.accountRef),
            input.providerKey,
            input.planLabel
          )
        : undefined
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
    ...(typeof input.displayName === 'string' || clearDisplayName
      ? { displayName: input.displayName }
      : {}),
    kind: input.kind,
    ...(planId !== undefined ? { planId } : {}),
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

/** Makes the caller the owner of an account nobody owns; repeating it is harmless. */
export async function claimAccount(
  organizationId: string,
  accountRef: string,
  actorUserId: string | null
): Promise<ServiceResult<Account>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  if (!actorUserId) return { data: null, error: getError('projects/forbidden') }
  const existing = await repository.findAccountByRef(tenant.data.id, accountRef)
  if (!existing)
    return { data: null, error: getError('projects/account-not-found') }
  if (existing.ownerUserId === actorUserId)
    return { data: serializeAccount(existing), error: null }
  if (existing.ownerUserId)
    return { data: null, error: getError('projects/forbidden') }
  const row = await repository.updateAccountByRef(tenant.data.id, accountRef, {
    ownerUserId: actorUserId,
    now: toDbUnixSeconds(nowUnixSeconds()),
  })
  if (!row) return { data: null, error: getError('projects/account-not-found') }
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

export async function updateAccountKeepAlive(
  organizationId: string,
  accountRef: string,
  input: KeepAliveSettings,
  actorUserId: string | null
): Promise<ServiceResult<AccountKeepAliveResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const existing = await repository.findAccountByRef(tenant.data.id, accountRef)
  const viewer = { userId: actorUserId }
  if (!existing || !canSee(viewer, existing, 'fleet'))
    return { data: null, error: getError('projects/account-not-found') }
  // Pings spend the owner's quota, so a user other than the owner cannot set them.
  if (
    actorUserId &&
    existing.ownerUserId &&
    existing.ownerUserId !== actorUserId
  )
    return { data: null, error: getError('projects/forbidden') }
  const now = nowUnixSeconds()
  const offeredModels = input.model
    ? await repository.listReportedAccountModels(existing, now)
    : []
  if (
    input.model &&
    offeredModels.length &&
    !offeredModels.includes(input.model)
  ) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: `Model ${input.model} is not offered. Offered models: ${offeredModels.join(', ')}.`,
        param: 'model',
        details: { offeredModels },
      }),
    }
  }
  const row = await repository.updateAccountByRef(tenant.data.id, accountRef, {
    keepAlive: input,
    now: toDbUnixSeconds(now),
  })
  if (!row) return { data: null, error: getError('projects/account-not-found') }
  return {
    data: {
      keepAlive: readKeepAlive(row.keepAlive),
      offeredModelsRecorded: offeredModels.length > 0,
    },
    error: null,
  }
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

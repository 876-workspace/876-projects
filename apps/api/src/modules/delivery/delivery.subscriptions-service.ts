import type {
  AccountSubscription,
  AccountSubscriptionList,
  AccountSubscriptionWithHistory,
  CreateAccountSubscriptionInput,
  ListAccountSubscriptionsQuery,
  UpdateAccountSubscriptionInput,
} from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { inTransaction } from './delivery.plan-catalog-repository.js'
import * as repository from './delivery.subscriptions-repository.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'

class SubscriptionRejection extends Error {
  constructor(readonly error: ProjectsError) {
    super(error.message)
  }
}

/** Strips redundant zeros so "20.0000" and "20" compare equal. */
export function normalizeDecimal(value: string): string {
  const [whole = '0', fraction = ''] = value.trim().split('.')
  const digits = whole.replace(/^0+(?=\d)/, '')
  const trimmed = fraction.replace(/0+$/, '')
  return trimmed ? `${digits}.${trimmed}` : digits
}

function nullableTimestamp(
  value: number | null | undefined
): bigint | null | undefined {
  if (value === undefined) return undefined
  return value === null ? null : toDbUnixSeconds(value)
}

function fieldsOf(
  row: repository.SubscriptionRow
): repository.SubscriptionFields {
  return {
    planId: row.planId,
    priceAmount: normalizeDecimal(row.priceAmount.toFixed()),
    currency: row.currency,
    period: row.period,
    startedAt: row.startedAt,
    renewsAt: row.renewsAt,
    renew: row.renew,
    cancelledAt: row.cancelledAt,
    notes: row.notes,
  }
}

function sameFields(
  a: repository.SubscriptionFields,
  b: repository.SubscriptionFields
): boolean {
  return (Object.keys(a) as (keyof repository.SubscriptionFields)[]).every(
    (field) => a[field] === b[field]
  )
}

function serializeShared(row: {
  planId: string
  priceAmount: { toFixed(): string }
  currency: string
  period: string
  startedAt: bigint
  renewsAt: bigint | null
  renew: boolean
  cancelledAt: bigint | null
  notes: string | null
}) {
  return {
    planId: row.planId,
    priceAmount: normalizeDecimal(row.priceAmount.toFixed()),
    currency: row.currency,
    period: row.period as AccountSubscription['period'],
    startedAt: fromDbUnixSeconds(row.startedAt),
    renewsAt: nullableFromDbUnixSeconds(row.renewsAt),
    renew: row.renew,
    cancelledAt: nullableFromDbUnixSeconds(row.cancelledAt),
    notes: row.notes,
  }
}

export function serializeSubscription(
  row: repository.SubscriptionRow
): AccountSubscription {
  return {
    id: row.id,
    accountRef: row.account.accountRef,
    ...serializeShared(row),
    revision: row.revision,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

function serializeWithHistory(
  row: repository.SubscriptionWithHistoryRow
): AccountSubscriptionWithHistory {
  return {
    ...serializeSubscription(row),
    history: row.history.map((entry) => ({
      revision: entry.revision,
      changeKind:
        entry.changeKind as AccountSubscriptionWithHistory['history'][number]['changeKind'],
      ...serializeShared(entry),
      changedAt: fromDbUnixSeconds(entry.changedAt),
    })),
  }
}

export async function createSubscription(
  organizationId: string,
  input: CreateAccountSubscriptionInput
): Promise<ServiceResult<AccountSubscription>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const account = await repository.findAccountByRef(
    tenant.data.id,
    input.accountRef
  )
  if (!account)
    return { data: null, error: getError('projects/account-not-found') }
  const now = toDbUnixSeconds(nowUnixSeconds())
  const row = await inTransaction(async (tx) => {
    if (!(await repository.planExists(tx, tenant.data.id, input.planId))) {
      return null
    }
    return repository.createSubscription(tx, {
      id: generateId('subscription'),
      historyId: generateId('subscriptionHistory'),
      tenantId: tenant.data.id,
      accountId: account.id,
      fields: {
        planId: input.planId,
        priceAmount: normalizeDecimal(input.priceAmount),
        currency: input.currency,
        period: input.period,
        startedAt: toDbUnixSeconds(input.startedAt),
        renewsAt: nullableTimestamp(input.renewsAt) ?? null,
        renew: input.renew ?? true,
        cancelledAt: null,
        notes: input.notes ?? null,
      },
      now,
    })
  })
  if (!row) return { data: null, error: getError('projects/ai-plan-not-found') }
  return { data: serializeSubscription(row), error: null }
}

export async function updateSubscription(
  organizationId: string,
  subscriptionId: string,
  input: UpdateAccountSubscriptionInput
): Promise<ServiceResult<AccountSubscription>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const now = toDbUnixSeconds(nowUnixSeconds())
  try {
    const row = await inTransaction(async (tx) => {
      const current = await repository.findSubscription(
        tx,
        tenant.data.id,
        subscriptionId
      )
      if (!current) {
        throw new SubscriptionRejection(
          getError('projects/subscription-not-found')
        )
      }
      if (
        input.planId !== undefined &&
        !(await repository.planExists(tx, tenant.data.id, input.planId))
      ) {
        throw new SubscriptionRejection(getError('projects/ai-plan-not-found'))
      }
      const before = fieldsOf(current)
      const renewsAt = nullableTimestamp(input.renewsAt)
      const cancelledAt = nullableTimestamp(input.cancelledAt)
      const after: repository.SubscriptionFields = {
        ...before,
        ...(input.planId !== undefined ? { planId: input.planId } : {}),
        ...(input.priceAmount !== undefined
          ? { priceAmount: normalizeDecimal(input.priceAmount) }
          : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.period !== undefined ? { period: input.period } : {}),
        ...(renewsAt !== undefined ? { renewsAt } : {}),
        ...(input.renew !== undefined ? { renew: input.renew } : {}),
        ...(cancelledAt !== undefined ? { cancelledAt } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      }
      if (sameFields(before, after)) return current
      const changeKind =
        before.cancelledAt === null && after.cancelledAt !== null
          ? 'cancelled'
          : 'updated'
      const updated = await repository.updateSubscription(tx, {
        historyId: generateId('subscriptionHistory'),
        tenantId: tenant.data.id,
        current,
        changeKind,
        fields: after,
        now,
      })
      if (!updated) {
        throw new SubscriptionRejection(
          getError('projects/subscription-conflict')
        )
      }
      return updated
    })
    return { data: serializeSubscription(row), error: null }
  } catch (error) {
    if (error instanceof SubscriptionRejection) {
      return { data: null, error: error.error }
    }
    throw error
  }
}

export async function listSubscriptions(
  organizationId: string,
  query: ListAccountSubscriptionsQuery = {}
): Promise<ServiceResult<AccountSubscriptionList>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const rows = await repository.listSubscriptions(tenant.data.id, query)
  return {
    data: { subscriptions: rows.map(serializeSubscription) },
    error: null,
  }
}

export async function retrieveSubscription(
  organizationId: string,
  subscriptionId: string
): Promise<ServiceResult<AccountSubscriptionWithHistory>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const row = await repository.retrieveSubscription(
    tenant.data.id,
    subscriptionId
  )
  if (!row) {
    return { data: null, error: getError('projects/subscription-not-found') }
  }
  return { data: serializeWithHistory(row), error: null }
}

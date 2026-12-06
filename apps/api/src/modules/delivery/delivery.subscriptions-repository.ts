import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { Db } from './delivery.plan-catalog-repository.js'

export type SubscriptionRow = Prisma.SubscriptionGetPayload<{
  include: { account: { select: { accountRef: true } } }
}>
export type SubscriptionWithHistoryRow = Prisma.SubscriptionGetPayload<{
  include: {
    account: { select: { accountRef: true } }
    history: true
  }
}>
export type SubscriptionHistoryRow =
  SubscriptionWithHistoryRow['history'][number]

const withAccountRef = { account: { select: { accountRef: true } } } as const

export type SubscriptionFields = {
  planId: string
  priceAmount: string
  currency: string
  period: string
  startedAt: bigint
  renewsAt: bigint | null
  renew: boolean
  cancelledAt: bigint | null
  notes: string | null
}

export function findAccountByRef(
  tenantId: string,
  accountRef: string
): Promise<{ id: string; accountRef: string } | null> {
  return prisma.account.findUnique({
    where: { tenantId_accountRef: { tenantId, accountRef } },
    select: { id: true, accountRef: true },
  })
}

export async function planExists(
  db: Db,
  tenantId: string,
  planId: string
): Promise<boolean> {
  const plan = await db.aiPlan.findFirst({
    where: {
      id: planId,
      OR: [{ tenantId }, { tenantId: null }],
    },
    select: { id: true },
  })
  return plan !== null
}

export function findSubscription(
  db: Db,
  tenantId: string,
  id: string
): Promise<SubscriptionRow | null> {
  return db.subscription.findFirst({
    where: { tenantId, id },
    include: withAccountRef,
  })
}

export function retrieveSubscription(
  tenantId: string,
  id: string
): Promise<SubscriptionWithHistoryRow | null> {
  return prisma.subscription.findFirst({
    where: { tenantId, id },
    include: {
      ...withAccountRef,
      history: { orderBy: { revision: 'asc' } },
    },
  })
}

export function listSubscriptions(
  tenantId: string,
  filters: {
    accountRef?: string
    planId?: string
    state?: 'active' | 'cancelled'
  }
): Promise<SubscriptionRow[]> {
  return prisma.subscription.findMany({
    where: {
      tenantId,
      ...(filters.accountRef
        ? { account: { accountRef: filters.accountRef } }
        : {}),
      ...(filters.planId ? { planId: filters.planId } : {}),
      ...(filters.state === 'active' ? { cancelledAt: null } : {}),
      ...(filters.state === 'cancelled' ? { cancelledAt: { not: null } } : {}),
    },
    include: withAccountRef,
    orderBy: { createdAt: 'asc' },
  })
}

async function appendHistory(
  db: Db,
  params: {
    id: string
    tenantId: string
    subscriptionId: string
    accountId: string
    revision: number
    changeKind: string
    fields: SubscriptionFields
    now: bigint
  }
): Promise<void> {
  await db.subscriptionHistory.create({
    data: {
      id: params.id,
      tenantId: params.tenantId,
      subscriptionId: params.subscriptionId,
      revision: params.revision,
      changeKind: params.changeKind,
      accountId: params.accountId,
      ...params.fields,
      changedAt: params.now,
    },
  })
}

export async function createSubscription(
  db: Db,
  params: {
    id: string
    historyId: string
    tenantId: string
    accountId: string
    fields: SubscriptionFields
    now: bigint
  }
): Promise<SubscriptionRow> {
  const row = await db.subscription.create({
    data: {
      id: params.id,
      tenantId: params.tenantId,
      accountId: params.accountId,
      ...params.fields,
      revision: 1,
      createdAt: params.now,
      updatedAt: params.now,
    },
    include: withAccountRef,
  })
  await appendHistory(db, {
    id: params.historyId,
    tenantId: params.tenantId,
    subscriptionId: row.id,
    accountId: params.accountId,
    revision: 1,
    changeKind: 'created',
    fields: params.fields,
    now: params.now,
  })
  return row
}

/** Applies a change if the revision still matches; returns null when it moved. */
export async function updateSubscription(
  db: Db,
  params: {
    historyId: string
    tenantId: string
    current: SubscriptionRow
    changeKind: string
    fields: SubscriptionFields
    now: bigint
  }
): Promise<SubscriptionRow | null> {
  const revision = params.current.revision + 1
  const { count } = await db.subscription.updateMany({
    where: { id: params.current.id, revision: params.current.revision },
    data: { ...params.fields, revision, updatedAt: params.now },
  })
  if (count === 0) return null
  await appendHistory(db, {
    id: params.historyId,
    tenantId: params.tenantId,
    subscriptionId: params.current.id,
    accountId: params.current.accountId,
    revision,
    changeKind: params.changeKind,
    fields: params.fields,
    now: params.now,
  })
  return findSubscription(db, params.tenantId, params.current.id)
}

import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { listAccounts } from './delivery.accounts-repository.js'
import { buildUsageAccountLimits } from './delivery.quota-windows.js'
import {
  canSee,
  hiddenAccountRefs,
  NO_MONEY_VIEWER,
  type FleetViewer,
  type UsageMoneyViewer,
} from './delivery.fleet-access.js'
import { recordReadingIfChanged } from './delivery.usage-history.js'
import * as repository from './delivery.repository.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'
import type {
  ExecutionUsageRead,
  ExecutionUsageRollup,
  LimitSnapshotInput,
  RecordLimitSnapshotsInput,
  RecordLimitSnapshotsResult,
  SubscriptionShare,
  UsageAccountLimits,
  UsageFigures,
  UsageRankBy,
  UsageSummaryGroup,
  UsageSummaryGroupBy,
  UsageSummaryQuery,
} from '@876/projects'
import {
  addTokenCounts,
  emptyTokenCounts,
  OTHER_USAGE_GROUP,
  totalTokens,
} from '@876/projects'
import { USAGE_FRESH_SECONDS } from '@876/projects/usage-ledger'
import { completenessOf } from './delivery.usage-completeness.js'
import {
  aggregateUsage,
  groupFigures,
  matchingExecutions,
  splitUsage,
  subscriptionWork,
  type AggregatedUsage,
  type AggregateGroupBy,
  type UsageGroup,
  type UsageScope,
} from './delivery.usage-aggregate.js'
import { agentFigures, usageByAgent } from './delivery.usage-agents.js'
import {
  changedDays,
  dailyRowsOf,
  partOf,
  replaceDailyRows,
  storedText,
  utcDay,
} from './delivery.usage-daily.js'
import { sumParts } from './delivery.usage-figures.js'
import { resolveUsageScope } from './delivery.usage-filters.js'
import { usageLabels } from './delivery.usage-labels.js'
import {
  loadPriceBooks,
  moneyOf,
  type UsageRecordRow,
} from './delivery.usage-money.js'
import { selectObservations } from './delivery.usage-selection.js'
import { subscriptionShareOf } from './delivery.usage-share.js'

type UsageDb = Prisma.TransactionClient | typeof prisma

/** What an upload says about the state of the read, beside its records. */
export type UsageReadUpdate = {
  durationMs?: number
  /** `finished` after the last read of an ended session, `open` when more can come. */
  read?: 'finished' | 'open'
  /** The session file could not be found, or was found again. */
  fileMissing?: boolean
  harnessTotalTokens?: number
}

/**
 * Everything stored for the native sessions of an execution. The tool's own
 * total of a resumed session holds what earlier executions spent in it.
 */
async function sessionTotalTokens(
  db: UsageDb,
  tenantId: string,
  executionId: string,
  observations: UsageRecordRow[]
): Promise<bigint> {
  const own = totalTokens(
    observations.reduce((totals, row) => {
      addTokenCounts(totals, row)
      return totals
    }, emptyTokenCounts())
  )
  const sessions = new Set(
    observations.flatMap((row) => row.nativeSessionId ?? [])
  )
  if (sessions.size === 0) return BigInt(own ?? 0)
  const others = await db.usageObservation.aggregate({
    where: {
      tenantId,
      nativeSessionId: { in: [...sessions] },
      executionId: { not: executionId },
    },
    _sum: { inputTokens: true, outputTokens: true },
  })
  return (
    BigInt(own ?? 0) +
    BigInt(others._sum.inputTokens ?? 0) +
    BigInt(others._sum.outputTokens ?? 0)
  )
}

/** Everything about the usage of one execution, from its records. */
export async function computeExecutionUsage(
  tenantId: string,
  executionId: string,
  update: UsageReadUpdate = {},
  db: UsageDb = prisma
) {
  const [execution, stored, existingUsage] = await Promise.all([
    db.execution.findFirst({
      where: { id: executionId, tenantId },
      select: { id: true, routeKey: true, runtimeConfiguration: true },
    }),
    db.usageObservation.findMany({
      where: { tenantId, executionId },
    }),
    db.executionUsage.findFirst({
      where: { tenantId, executionId },
      select: {
        lastReadAt: true,
        harnessTotalTokens: true,
        incompleteReasons: true,
      },
    }),
  ])
  const observations = selectObservations(stored)
  const books = await loadPriceBooks(
    observations,
    execution ? [execution] : [],
    db
  )
  const priced = observations.map((record) => ({
    record,
    money: moneyOf(record, books),
  }))

  const lastReadAt =
    update.read === 'finished'
      ? toDbUnixSeconds(nowUnixSeconds())
      : update.read === 'open'
        ? null
        : (existingUsage?.lastReadAt ?? null)
  const harnessTotalTokens =
    update.harnessTotalTokens !== undefined
      ? BigInt(update.harnessTotalTokens)
      : (existingUsage?.harnessTotalTokens ?? null)
  const state = completenessOf({
    records: observations,
    finalRead: lastReadAt !== null,
    fileMissing:
      update.fileMissing ??
      existingUsage?.incompleteReasons.includes('file-missing') ??
      false,
    harnessTotalTokens,
    capturedTotalTokens:
      harnessTotalTokens === null
        ? 0n
        : await sessionTotalTokens(db, tenantId, executionId, observations),
  })

  return {
    priced,
    rows: dailyRowsOf(priced),
    lastReadAt,
    harnessTotalTokens,
    state,
  }
}

type ComputedUsage = Awaited<ReturnType<typeof computeExecutionUsage>>

/** The columns of ExecutionUsage that follow from the records: the sum of its days. */
function executionUsageColumns({
  rows,
  lastReadAt,
  harnessTotalTokens,
  state,
}: ComputedUsage) {
  const { tokens, webSearchRequests, money } = sumParts(rows.map(partOf))
  const { requests, currency, billedCash: _billed, ...amounts } = money
  return {
    ...tokens,
    webSearchRequests,
    requestCount: requests,
    ...amounts,
    apiValueCurrency: currency,
    lastReadAt,
    harnessTotalTokens,
    ...state,
  }
}

/**
 * Rebuilds ExecutionUsage and its daily totals from
 * the records. The caller holds the lock of the execution.
 */
export async function recomputeExecutionUsage(
  tenantId: string,
  executionId: string,
  update: UsageReadUpdate = {},
  tx: Prisma.TransactionClient
): Promise<void> {
  const computed = await computeExecutionUsage(
    tenantId,
    executionId,
    update,
    tx
  )
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  await replaceDailyRows(tx, {
    tenantId,
    executionId,
    rows: computed.rows,
    updatedAt: timestamp,
  })
  await repository.upsertExecutionUsage(
    {
      id: generateId('executionUsage'),
      tenantId,
      executionId,
      ...executionUsageColumns(computed),
      durationMs: update.durationMs,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    tx
  )
}

/** Close reads whose only possible change is clearing the running reason. */
export async function finishUnchangedUsage(
  tenantId: string,
  ids: string[],
  tx: Prisma.TransactionClient
) {
  if (!ids.length) return []
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  return tx.executionUsage.updateManyAndReturn({
    where: {
      tenantId,
      executionId: { in: ids },
      harnessTotalTokens: null,
      OR: [
        { completeness: 'complete', incompleteReasons: { isEmpty: true } },
        { incompleteReasons: { equals: ['running'] } },
      ],
    },
    data: {
      lastReadAt: timestamp,
      updatedAt: timestamp,
      completeness: 'complete',
      incompleteReasons: [],
    },
    select: { executionId: true },
  })
}

/** Whether a recompute would change what is stored for an execution. */
export async function isUsageOutdated(
  tenantId: string,
  executionId: string,
  db: UsageDb = prisma
): Promise<boolean> {
  const where = { tenantId, executionId }
  const [computed, usage, days] = await Promise.all([
    computeExecutionUsage(tenantId, executionId, {}, db),
    db.executionUsage.findFirst({ where }),
    db.usageDailyTotal.findMany({ where }),
  ])
  if (changedDays(days, computed.rows).size > 0) return true
  return Object.entries(executionUsageColumns(computed)).some(
    ([column, value]) =>
      storedText(usage?.[column as keyof typeof usage]) !== storedText(value)
  )
}

/**
 * The usage of one execution, alone and with all that it started. One that
 * never ran has no group, and its usage is not available.
 */
async function executionGroups(
  tenantId: string,
  scope: UsageScope & { executionId: string },
  viewer: UsageMoneyViewer
): Promise<{ own: UsageGroup; inclusive: UsageGroup }> {
  const { total, groups } = await aggregateUsage(
    tenantId,
    scope,
    'execution',
    viewer
  )
  const own = groups.get(scope.executionId)
  if (own) return { own, inclusive: total }
  const unavailable = {
    completeness: 'unavailable',
    incompleteReasons: [],
    executions: 1,
  } as const satisfies UsageGroup['states'][number]
  return {
    own: { usage: sumParts([]), states: [unavailable], restricted: false },
    inclusive: { ...total, states: [...total.states, unavailable] },
  }
}

/** The usage of one execution for a viewer. Without a viewer, payments are hidden. */
export async function readExecutionRollup(
  tenantId: string,
  executionId: string,
  viewer: UsageMoneyViewer = NO_MONEY_VIEWER
): Promise<ExecutionUsageRollup> {
  const { own } = await executionGroups(
    tenantId,
    { executionId, descendants: false },
    viewer
  )
  return { executionId, ...groupFigures(own) }
}

export async function getExecutionUsage(
  organizationId: string,
  executionId: string,
  viewer: UsageMoneyViewer = NO_MONEY_VIEWER,
  readableProjectIds?: string[]
): Promise<ServiceResult<ExecutionUsageRead>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const tenantId = tenant.data.id
  const execution = await repository.retrieveExecution(tenantId, executionId)
  if (!execution)
    return { data: null, error: getError('projects/execution-not-found') }
  const [{ own, inclusive }, computed, subscriptionShare] = await Promise.all([
    executionGroups(
      tenantId,
      { executionId, projectIds: readableProjectIds },
      viewer
    ),
    computeExecutionUsage(tenantId, executionId),
    subscriptionShareOf({
      tenantId,
      work: await subscriptionWork(tenantId, {
        executionId,
        descendants: false,
      }),
      viewer,
    }),
  ])
  return {
    data: {
      executionId,
      own: groupFigures(own),
      inclusive: groupFigures(inclusive),
      agents: agentFigures(
        await usageByAgent(tenantId, { ...computed, viewer })
      ),
      continuationOf: execution.continuationOfExecutionId ?? null,
      subscriptionShare,
    },
    error: null,
  }
}

export async function recordLimitSnapshots(
  organizationId: string,
  body: RecordLimitSnapshotsInput
): Promise<ServiceResult<RecordLimitSnapshotsResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const tenantId = tenant.data.id
  for (const snapshot of body.snapshots as LimitSnapshotInput[]) {
    const values = {
      observedOnMachineId: snapshot.observedOnMachineId,
      windowMinutes: snapshot.windowMinutes,
      scope: snapshot.scope ?? 'account',
      rawId: snapshot.rawId ?? null,
      unit: snapshot.unit ?? null,
      used: snapshot.cleared ? null : (snapshot.used ?? null),
      limit: snapshot.cleared ? null : (snapshot.limit ?? null),
      state: snapshot.state,
      cleared: snapshot.cleared ?? false,
      provenance: snapshot.provenance,
      usedPercent: snapshot.cleared ? null : snapshot.usedPercent,
      confidence: snapshot.confidence ?? 'medium',
      resetsAt:
        snapshot.cleared || snapshot.resetsAt === null
          ? null
          : toDbUnixSeconds(snapshot.resetsAt),
      observedAt: toDbUnixSeconds(snapshot.observedAt),
      receivedAt: toDbUnixSeconds(nowUnixSeconds()),
      unreadableReason: snapshot.unreadableReason ?? null,
      unreadableAt: snapshot.unreadableReason
        ? toDbUnixSeconds(snapshot.unreadableAt ?? snapshot.observedAt)
        : null,
    }
    // No machine in the key: a reading taken on one machine answers the others.
    // A missing scopeModel is null, never "any": undefined would match every row.
    const key = {
      tenantId,
      harnessKey: snapshot.harnessKey,
      accountRef: snapshot.accountRef,
      bucket: snapshot.bucket,
      windowKind: snapshot.windowKind,
      scopeModel: snapshot.scopeModel ?? null,
    }
    const existing = await prisma.agentLimitSnapshot.findFirst({
      where: key,
      select: {
        id: true,
        observedAt: true,
        cleared: true,
        state: true,
        usedPercent: true,
        used: true,
        limit: true,
        resetsAt: true,
        observedOnMachineId: true,
        unreadableAt: true,
      },
    })
    // An older reading (another session on the same account) never replaces a newer one.
    if (
      existing &&
      (existing.observedAt > values.observedAt ||
        (existing.observedAt === values.observedAt &&
          existing.cleared &&
          !values.cleared))
    )
      continue
    // One machine's failed read says nothing about a reading another machine took
    // while that reading is fresh: it neither marks it nor replaces its percentage.
    if (
      existing &&
      values.unreadableAt !== null &&
      existing.observedOnMachineId !== values.observedOnMachineId &&
      values.unreadableAt - existing.observedAt < BigInt(USAGE_FRESH_SECONDS) &&
      (existing.observedAt === values.observedAt ||
        (existing.usedPercent !== null && values.usedPercent === null))
    )
      continue
    // A failed read after the stored reading marks it; its times do not move.
    if (
      existing &&
      existing.observedAt === values.observedAt &&
      values.unreadableAt !== null &&
      (existing.unreadableAt === null ||
        existing.unreadableAt < values.unreadableAt)
    ) {
      await prisma.agentLimitSnapshot.updateMany({
        where: { id: existing.id, tenantId, observedAt: values.observedAt },
        data: {
          unreadableReason: values.unreadableReason,
          unreadableAt: values.unreadableAt,
        },
      })
      continue
    }
    const observed = values.cleared
      ? { observedAt: { lte: values.observedAt } }
      : {
          OR: [
            { observedAt: { lt: values.observedAt } },
            { observedAt: values.observedAt, cleared: false },
          ],
        }
    // The same reading delivered again, or the same value read again: only the time moves.
    const unchanged =
      existing &&
      existing.cleared === values.cleared &&
      existing.state === values.state &&
      existing.usedPercent === values.usedPercent &&
      existing.used === values.used &&
      existing.limit === values.limit &&
      existing.resetsAt === values.resetsAt
    if (existing && unchanged) {
      if (existing.observedAt < values.observedAt)
        await prisma.agentLimitSnapshot.updateMany({
          where: { id: existing.id, tenantId, ...observed },
          data: {
            observedAt: values.observedAt,
            observedOnMachineId: values.observedOnMachineId,
            receivedAt: values.receivedAt,
            unreadableReason: values.unreadableReason,
            unreadableAt: values.unreadableAt,
          },
        })
    } else if (existing) {
      await prisma.agentLimitSnapshot.updateMany({
        where: {
          id: existing.id,
          tenantId,
          ...observed,
        },
        data: values,
      })
    } else {
      try {
        await prisma.agentLimitSnapshot.create({
          data: { id: generateId('limitSnapshot'), ...key, ...values },
        })
      } catch (error) {
        // A concurrent post created the row first: keep the newer reading.
        if (
          !(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2002'
        )
          throw error
        await prisma.agentLimitSnapshot.updateMany({
          where: { ...key, ...observed },
          data: values,
        })
      }
    }
    if (!unchanged)
      await recordReadingIfChanged(key, {
        state: values.state,
        cleared: values.cleared,
        usedPercent: values.usedPercent,
        resetsAt: values.resetsAt,
        observedAt: values.observedAt,
        observedOnMachineId: values.observedOnMachineId,
      })
    if (snapshot.state === 'available' && !snapshot.cleared) {
      await repository.clearBucketRouteSuspensions({
        tenantId,
        harnessKey: snapshot.harnessKey,
        accountRef: snapshot.accountRef,
        bucket: snapshot.bucket,
        now: toDbUnixSeconds(nowUnixSeconds()),
        reasonOnly: 'quota',
        observedAtUpTo: values.observedAt,
      })
    }
  }
  return { data: { recorded: body.snapshots.length }, error: null }
}

export type UsageSummary = {
  since: string | null
  until: string
  groupBy: UsageSummaryGroupBy
  total: UsageFigures
  groups: UsageSummaryGroup[]
  rest: ({ groups: number } & UsageFigures) | null
  splitGroups?: UsageSummaryGroup[]
  subscriptionShare?: SubscriptionShare | null
  limits: UsageAccountLimits[]
}

/** Tokens and API-price value of each Run, over its whole life. */
export async function usageByRun(tenantId: string, runIds: string[]) {
  const { groups } = await aggregateUsage(
    tenantId,
    { runIds, descendants: false },
    'run',
    NO_MONEY_VIEWER
  )
  return new Map(
    [...groups].map(([runId, group]) => {
      const { apiValue, currency, ...figures } = groupFigures(group)
      return [
        runId,
        {
          tokens: totalTokens(figures) || null,
          apiValue:
            apiValue !== null && currency !== null
              ? { amount: apiValue, currency }
              : null,
        },
      ]
    })
  )
}

const SHOWN_SPLIT_KEYS = 5

/** The keys of a split, the largest first by what the query ranks by. */
function rankedGroups(
  { groups }: AggregatedUsage,
  rankBy: UsageRankBy
): [string, UsageGroup][] {
  // The groups come by API-price value. The sort keeps that order between equals.
  if (rankBy === 'api-value') return [...groups]
  const sizeOf = ({ usage, restricted }: UsageGroup) =>
    rankBy === 'tokens'
      ? totalTokens(usage.tokens)
      : // The order must not tell what a hidden payment was.
        restricted
        ? null
        : (usage.money.cash?.toNumber() ?? null)
  return [...groups].sort(
    ([, a], [, b]) => (sizeOf(b) ?? -1) - (sizeOf(a) ?? -1)
  )
}

/** Each group by the largest keys of the split over the whole scope, and the others. */
async function splitOf(
  tenantId: string,
  scope: UsageScope,
  groupBy: AggregateGroupBy,
  splitBy: AggregateGroupBy,
  rankBy: UsageRankBy,
  reader: { projectIds?: string[]; money: UsageMoneyViewer }
) {
  const totals = rankedGroups(
    await aggregateUsage(tenantId, scope, splitBy, reader.money),
    rankBy
  )
  // A coding tool can be called `other`, which here means all the rest.
  const shown = totals
    .map(([key]) => key)
    .filter((key) => key !== OTHER_USAGE_GROUP)
    .slice(0, SHOWN_SPLIT_KEYS)
  const [parts, labels] = await Promise.all([
    splitUsage(tenantId, scope, groupBy, splitBy, shown, reader.money),
    usageLabels(
      tenantId,
      splitBy,
      totals.map(([key]) => key),
      reader
    ),
  ])
  return {
    splitGroups: totals.map(([key, group]) => ({
      key,
      label: labels.get(key) ?? null,
      ...groupFigures(group),
    })),
    split: (groupKey: string) => {
      const byKey = parts.get(groupKey)
      return [...shown, null].flatMap((key) => {
        const group = byKey?.get(key)
        return group
          ? [
              {
                key: key ?? OTHER_USAGE_GROUP,
                label: key === null ? 'Other' : (labels.get(key) ?? null),
                figures: groupFigures(group),
              },
            ]
          : []
      })
    },
  }
}

/** The agents of the execution that the scope names, when the scope holds it. */
async function agentsOf(
  tenantId: string,
  scope: UsageScope,
  viewer: UsageMoneyViewer,
  limit?: number
): Promise<AggregatedUsage> {
  const { executionId, since, until, accountId } = scope
  const matching = executionId ? await matchingExecutions(tenantId, scope) : []
  if (!executionId || !matching.includes(executionId))
    return aggregateUsage(tenantId, { ...scope, runIds: [] }, 'day', viewer)
  const computed = await computeExecutionUsage(tenantId, executionId)
  return usageByAgent(tenantId, {
    ...computed,
    viewer,
    since,
    until,
    accountId,
    limit,
  })
}

export async function usageSummary(
  organizationId: string,
  query: UsageSummaryQuery,
  readableProjectIds?: string[],
  viewer?: FleetViewer,
  moneyViewer: UsageMoneyViewer = NO_MONEY_VIEWER
): Promise<ServiceResult<UsageSummary>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const tenantId = tenant.data.id

  const now = nowUnixSeconds()
  const since = query.since
  const until = query.until ?? utcDay(now)
  const groupBy = query.groupBy ?? 'model'
  const { limit } = query

  const resolved = await resolveUsageScope(
    { tenantId, projectIds: readableProjectIds, money: moneyViewer },
    query
  )
  if (resolved.error) return resolved
  const scope: UsageScope = { ...resolved.data, since, until }
  const reader = { projectIds: readableProjectIds, money: moneyViewer }
  const { splitBy } = query
  const [aggregated, split, subscriptionShare, snapshots, accounts] =
    await Promise.all([
      groupBy === 'agent'
        ? agentsOf(tenantId, scope, moneyViewer, limit)
        : aggregateUsage(tenantId, scope, groupBy, moneyViewer, limit),
      splitBy && groupBy !== 'agent'
        ? splitOf(
            tenantId,
            scope,
            groupBy,
            splitBy,
            query.rankBy ?? 'api-value',
            reader
          )
        : undefined,
      query.include === 'share'
        ? subscriptionShareOf({
            tenantId,
            work: await subscriptionWork(tenantId, scope),
            viewer: moneyViewer,
          })
        : undefined,
      prisma.agentLimitSnapshot.findMany({
        where: { tenantId },
        orderBy: { observedAt: 'desc' },
      }),
      listAccounts(tenantId),
    ])

  const labels = await usageLabels(
    tenantId,
    groupBy,
    [...aggregated.groups.keys()],
    reader
  )
  const groups = [...aggregated.groups].map(([key, group]) => ({
    key,
    label: labels.get(key) ?? null,
    ...groupFigures(group),
    ...(split ? { split: split.split(key) } : {}),
  }))
  if (groupBy === 'day') groups.sort((a, b) => a.key.localeCompare(b.key))
  const { rest } = aggregated

  // Another user's private account and its usage are not part of this viewer's summary.
  const visibleAccounts = accounts.filter((account) =>
    canSee(viewer, account, 'fleet')
  )
  const hiddenRefs = hiddenAccountRefs(viewer, accounts)
  const visibleSnapshots =
    hiddenRefs.size > 0
      ? snapshots.filter((row) => !hiddenRefs.has(row.accountRef))
      : snapshots

  return {
    data: {
      since: since ?? null,
      until,
      groupBy,
      total: groupFigures(aggregated.total),
      groups,
      rest: rest && { groups: rest.groups, ...groupFigures(rest.group) },
      ...(split ? { splitGroups: split.splitGroups } : {}),
      ...(subscriptionShare !== undefined ? { subscriptionShare } : {}),
      limits: buildUsageAccountLimits({
        accounts: visibleAccounts,
        snapshots: visibleSnapshots,
        now,
      }),
    },
    error: null,
  }
}

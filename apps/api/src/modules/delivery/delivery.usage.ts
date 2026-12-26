import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { resolveForProject } from '../preferences/index.js'
import { produceBudgetWarningNotice } from './delivery.notice-service.js'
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
  TokenCounts,
  UsageAccountLimits,
  UsageFigures,
  UsageSummaryGroup,
  UsageSummaryGroupBy,
  UsageSummaryQuery,
} from '@876/projects'
import { addTokenCounts, emptyTokenCounts, totalTokens } from '@876/projects'
import { USAGE_FRESH_SECONDS } from '@876/projects/usage-ledger'
import {
  completenessOf,
  type UsageState,
} from './delivery.usage-completeness.js'
import {
  addMoney,
  addWork,
  emptyWork,
  figuresOf,
  hidesPayment,
  type AccountOwners,
  type WorkUsage,
} from './delivery.usage-figures.js'
import {
  loadPriceBooks,
  moneyOf,
  ZERO,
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

async function accountOwners(
  tenantId: string,
  records: readonly Pick<UsageRecordRow, 'accountId'>[],
  db: UsageDb = prisma
): Promise<AccountOwners> {
  const ids = [...new Set(records.flatMap((row) => row.accountId ?? []))]
  if (ids.length === 0) return new Map()
  const accounts = await db.account.findMany({
    where: { tenantId, id: { in: ids } },
    select: { id: true, ownerUserId: true },
  })
  return new Map(accounts.map((account) => [account.id, account]))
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
  const work = emptyWork()
  const byModel: Record<string, TokenCounts> = {}
  const priced = observations.map((record) => {
    const money = moneyOf(record, books)
    addWork(work, record, money, false)
    const label = record.modelKey ?? record.rawModel ?? 'unknown'
    addTokenCounts((byModel[label] ??= emptyTokenCounts()), record)
    return { record, money }
  })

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
    work,
    money: addMoney(work.money),
    priced,
    byModel,
    lastReadAt,
    harnessTotalTokens,
    state,
  }
}

type ComputedUsage = Awaited<ReturnType<typeof computeExecutionUsage>>

/** The computed usage as one viewer may see it. */
async function rollupFor(
  tenantId: string,
  executionId: string,
  { work, money, state, priced }: ComputedUsage,
  viewer: UsageMoneyViewer
): Promise<ExecutionUsageRollup> {
  const records = priced.map(({ record }) => record)
  const owners = viewer.all ? new Map() : await accountOwners(tenantId, records)
  const restricted =
    !viewer.all &&
    records.some((record) => hidesPayment(viewer, record, owners))
  return {
    executionId,
    ...figuresOf(
      {
        ...work,
        restricted,
        executionIds: new Set([executionId]),
      },
      money,
      [state]
    ),
  }
}

/** The only writer of ExecutionUsage: derives it from this Execution's observations. */
export async function recomputeExecutionUsage(
  tenantId: string,
  executionId: string,
  update: UsageReadUpdate = {},
  db: UsageDb = prisma
): Promise<void> {
  const computed = await computeExecutionUsage(
    tenantId,
    executionId,
    update,
    db
  )
  const { work, money } = computed
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  await repository.upsertExecutionUsage(
    {
      id: generateId('executionUsage'),
      tenantId,
      executionId,
      ...work.tokens,
      webSearchRequests: work.webSearchRequests,
      requestCount: work.requests,
      durationMs: update.durationMs,
      apiValue: money.apiValue,
      apiValueCurrency: money.currency,
      cash: money.cash,
      cashCurrency: money.cashCurrency,
      cashState: money.cashState,
      cacheSavings: money.cacheSavings,
      unpricedRequests: money.unpricedRequests,
      unknownFundingRequests: money.unknownFundingRequests,
      missingRates: money.missingRates,
      lastReadAt: computed.lastReadAt,
      harnessTotalTokens: computed.harnessTotalTokens,
      ...computed.state,
      metadata: { byModel: computed.byModel },
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    db
  )
}

/** The usage of one execution for a viewer. Without a viewer, payments are hidden. */
export async function readExecutionRollup(
  tenantId: string,
  executionId: string,
  viewer: UsageMoneyViewer = NO_MONEY_VIEWER
): Promise<ExecutionUsageRollup> {
  const computed = await computeExecutionUsage(tenantId, executionId)
  return rollupFor(tenantId, executionId, computed, viewer)
}

export async function getExecutionUsage(
  organizationId: string,
  executionId: string,
  viewer: UsageMoneyViewer = NO_MONEY_VIEWER
): Promise<ServiceResult<ExecutionUsageRead>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const tenantId = tenant.data.id
  const execution = await repository.retrieveExecution(tenantId, executionId)
  if (!execution)
    return { data: null, error: getError('projects/execution-not-found') }
  const computed = await computeExecutionUsage(tenantId, executionId)
  const [rollup, subscriptionShare] = await Promise.all([
    rollupFor(tenantId, executionId, computed, viewer),
    subscriptionShareOf({ tenantId, work: computed.priced, viewer }),
  ])
  return { data: { ...rollup, subscriptionShare }, error: null }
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
  since: string
  until: string
  groupBy: UsageSummaryGroupBy
  total: UsageFigures
  groups: UsageSummaryGroup[]
  subscriptionShare?: SubscriptionShare | null
  limits: UsageAccountLimits[]
}

type GroupBy = UsageSummary['groupBy']

function dayStartSeconds(day: string): bigint {
  return BigInt(Math.floor(Date.parse(`${day}T00:00:00.000Z`) / 1000))
}

type UsageGroup = {
  work: WorkUsage
  states: UsageState[]
}

type AggregatedUsage = {
  total: UsageGroup
  groups: Map<string, UsageGroup>
  /** Every record with its money, for the share of a plan. */
  priced: ComputedUsage['priced']
}

/** Groups the records of a range. The money of each record is calculated once. */
async function aggregateUsage(
  tenantId: string,
  query: {
    since: string
    until: string
    groupBy: GroupBy
    projectId?: string
    projectIds?: string[]
    runId?: string
    /** Only what was recorded for these Runs themselves. */
    runIds?: string[]
    issueId?: string
    goalId?: string
  },
  viewer: UsageMoneyViewer
): Promise<AggregatedUsage> {
  const nothing = (): AggregatedUsage => ({
    total: { work: emptyWork(), states: [] },
    groups: new Map(),
    priced: [],
  })
  const hasScopedFilter = Boolean(
    query.projectId || query.runId || query.issueId || query.goalId
  )

  let executionIdFilter: { executionId: { in: string[] } } | null = null
  if (hasScopedFilter) {
    const executionIds = await repository.findExecutionIdsWithDescendants(
      tenantId,
      {
        projectId: query.projectId,
        projectIds: query.projectIds,
        runId: query.runId,
        issueId: query.issueId,
        goalId: query.goalId,
      }
    )
    if (executionIds.length === 0) return nothing()
    executionIdFilter = { executionId: { in: executionIds } }
  }

  const stored = await prisma.usageObservation.findMany({
    where: {
      tenantId,
      observedAt: {
        gte: dayStartSeconds(query.since),
        lt: dayStartSeconds(query.until) + 86400n,
      },
      ...(query.runIds ? { runId: { in: query.runIds } } : {}),
      ...(executionIdFilter
        ? executionIdFilter
        : query.projectIds !== undefined
          ? { projectId: { in: query.projectIds } }
          : {}),
    },
  })
  const observations = selectObservations(stored)
  if (observations.length === 0) return nothing()

  const executions = await prisma.execution.findMany({
    where: {
      tenantId,
      id: { in: [...new Set(observations.map((row) => row.executionId))] },
    },
    select: {
      id: true,
      routeKey: true,
      reasoningCanonical: true,
      runtimeConfiguration: true,
      harnessSession: { select: { userId: true } },
      usage: { select: { completeness: true, incompleteReasons: true } },
    },
  })
  const executionById = new Map(executions.map((exec) => [exec.id, exec]))
  const [books, owners] = await Promise.all([
    loadPriceBooks(observations, executions),
    viewer.all
      ? (new Map() as AccountOwners)
      : accountOwners(tenantId, observations),
  ])

  function groupKeyOf(row: UsageRecordRow): string {
    switch (query.groupBy) {
      case 'day':
        return new Date(Number(row.observedAt) * 1000)
          .toISOString()
          .slice(0, 10)
      case 'model':
        return row.modelKey ?? row.rawModel ?? 'unknown'
      case 'harness':
        return row.harnessKey ?? 'unknown'
      case 'project':
        return row.projectId ?? 'unknown'
      case 'user':
        return (
          executionById.get(row.executionId)?.harnessSession?.userId ??
          'unknown'
        )
      case 'run':
        return row.runId ?? 'unknown'
      case 'execution':
        return row.executionId
      case 'reasoning':
        return (
          executionById.get(row.executionId)?.reasoningCanonical ?? 'unknown'
        )
    }
  }

  const total = emptyWork()
  const groups = new Map<string, WorkUsage>()
  const priced = observations.map((record) => {
    const key = groupKeyOf(record)
    let group = groups.get(key)
    if (!group) groups.set(key, (group = emptyWork()))
    const money = moneyOf(record, books)
    const hidden = !viewer.all && hidesPayment(viewer, record, owners)
    addWork(group, record, money, hidden)
    addWork(total, record, money, hidden)
    return { record, money }
  })
  const withStates = (work: WorkUsage): UsageGroup => ({
    work,
    states: [...work.executionIds].map((id) =>
      storedState(executionById.get(id)?.usage)
    ),
  })
  return {
    total: withStates(total),
    groups: new Map([...groups].map(([key, work]) => [key, withStates(work)])),
    priced,
  }
}

const groupFigures = ({ work, states }: UsageGroup) =>
  figuresOf(work, addMoney(work.money), states)

/** The stored state; an execution whose usage was never added up is partial. */
function storedState(
  usage:
    { completeness: string; incompleteReasons: string[] } | null | undefined
): UsageState {
  return (usage ?? {
    completeness: 'partial',
    incompleteReasons: [],
  }) as UsageState
}

/** Tokens and API-price value of each Run, over its whole life. */
export async function usageByRun(tenantId: string, runIds: string[]) {
  const { groups } = await aggregateUsage(
    tenantId,
    {
      since: '2000-01-01',
      until: new Date(nowUnixSeconds() * 1000).toISOString().slice(0, 10),
      groupBy: 'run',
      runIds,
    },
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

  if (readableProjectIds !== undefined) {
    if (query.projectId && !readableProjectIds.includes(query.projectId)) {
      return { data: null, error: getError('projects/project-not-found') }
    }
    if (query.runId) {
      const run = await prisma.run.findFirst({
        where: { tenantId, id: query.runId },
        select: { projectId: true },
      })
      if (!run || !readableProjectIds.includes(run.projectId)) {
        return { data: null, error: getError('projects/run-not-found') }
      }
    }
    if (query.issueId) {
      const issue = await prisma.issue.findFirst({
        where: { tenantId, id: query.issueId },
        select: { projectId: true },
      })
      if (
        !issue ||
        (issue.projectId && !readableProjectIds.includes(issue.projectId))
      ) {
        return { data: null, error: getError('projects/issue-not-found') }
      }
    }
    if (query.goalId) {
      const goal = await prisma.goal.findFirst({
        where: { tenantId, id: query.goalId },
        select: { projectId: true },
      })
      if (!goal || !readableProjectIds.includes(goal.projectId)) {
        return { data: null, error: getError('projects/goal-not-found') }
      }
    }
  }

  const now = nowUnixSeconds()
  const since = query.since
  const until = query.until ?? new Date(now * 1000).toISOString().slice(0, 10)
  const groupBy = query.groupBy ?? 'model'

  const [aggregated, snapshots, accounts] = await Promise.all([
    aggregateUsage(
      tenantId,
      {
        since,
        until,
        groupBy,
        projectId: query.projectId,
        projectIds: readableProjectIds,
        runId: query.runId,
        issueId: query.issueId,
        goalId: query.goalId,
      },
      moneyViewer
    ),
    prisma.agentLimitSnapshot.findMany({
      where: { tenantId },
      orderBy: { observedAt: 'desc' },
    }),
    listAccounts(tenantId),
  ])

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
      since,
      until,
      groupBy,
      total: groupFigures(aggregated.total),
      groups: [...aggregated.groups].map(([key, group]) => ({
        key,
        ...groupFigures(group),
      })),
      ...(query.include === 'share'
        ? {
            subscriptionShare: await subscriptionShareOf({
              tenantId,
              work: aggregated.priced,
              viewer: moneyViewer,
            }),
          }
        : {}),
      limits: buildUsageAccountLimits({
        accounts: visibleAccounts,
        snapshots: visibleSnapshots,
        now,
      }),
    },
    error: null,
  }
}

type UsageBudgetValue = {
  period: 'month'
  amount: number
  currency: string
  warnAtPercent: number[]
  mode: 'warn' | 'block-delegation'
}

export type BudgetStatus = {
  budget: UsageBudgetValue
  spent: Prisma.Decimal
  scope: string
  scopeKey: string
  isOrgScope: boolean
  month: string
}

/**
 * Preferences are stored under the organization id; usage rows under the tenant
 * id. Unpriced observations are not guessed: the priced subset is a lower bound,
 * so a warning is never raised that the real spend would not also justify.
 * A budget in another currency than the prices is skipped (null).
 */
export async function budgetStatus(
  organizationId: string,
  tenantId: string,
  projectId?: string | null
): Promise<BudgetStatus | null> {
  const resolvedList = await resolveForProject(
    organizationId,
    projectId ?? '',
    ['usage.budget']
  )
  const resolved = resolvedList.find((r) => r.key === 'usage.budget')
  const budget = (resolved?.value ?? null) as UsageBudgetValue | null
  if (!budget || typeof budget.amount !== 'number' || budget.amount <= 0) {
    return null
  }

  const isOrgScope = resolved?.source === 'organization' || !projectId
  const nowIso = new Date(nowUnixSeconds() * 1000).toISOString()
  const month = nowIso.slice(0, 7)

  const { total } = await aggregateUsage(
    tenantId,
    {
      since: `${month}-01`,
      until: nowIso.slice(0, 10),
      groupBy: 'project',
      ...(isOrgScope ? {} : { projectId: projectId! }),
    },
    NO_MONEY_VIEWER
  )
  const money = addMoney(total.work.money)
  if (
    money.currency !== budget.currency &&
    money.unpricedRequests < total.work.requests
  )
    return null
  const spent = money.apiValue ?? ZERO

  let scope = 'organization'
  let scopeKey = 'org'
  if (!isOrgScope && projectId) {
    scopeKey = projectId
    const project = await prisma.project.findFirst({
      where: { id: projectId, tenantId },
      select: { name: true },
    })
    scope = project?.name ?? projectId
  }
  return { budget, spent, scope, scopeKey, isOrgScope, month }
}

export async function checkBudgets(
  organizationId: string,
  tenantId: string,
  projectId?: string | null
): Promise<repository.ExecutionNoticeRow[]> {
  try {
    const status = await budgetStatus(organizationId, tenantId, projectId)
    if (!status) return []
    const { budget, spent: cost, scope, scopeKey, isOrgScope, month } = status

    const created: repository.ExecutionNoticeRow[] = []
    const amount = new Prisma.Decimal(budget.amount)
    const thresholds = [...(budget.warnAtPercent ?? [])].sort((a, b) => a - b)
    for (const percent of thresholds) {
      if (cost.mul(100).lt(amount.mul(percent))) continue
      created.push(
        ...(await produceBudgetWarningNotice({
          tenantId,
          scopeKey,
          scope,
          month,
          percent,
          period: budget.period,
          amount: budget.amount,
          currency: budget.currency,
          ...(isOrgScope ? {} : { projectId: projectId! }),
        }))
      )
    }
    return created
  } catch {
    return []
  }
}

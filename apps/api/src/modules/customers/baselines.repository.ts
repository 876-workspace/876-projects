import { getPrisma } from './customers-db.repository.js'
import type {
  Approval,
  ChangeOrder,
  ChangeOrderIssue,
  Prisma,
  PrismaClient,
  ScopeBaseline,
} from '../../db/generated/prisma/client.js'
import { generateId } from './kernel/ids.js'
import type { ScopeBaselineSnapshot } from './kernel/hash.js'
import { nowUnixSeconds, toDbUnixSeconds } from './kernel/timestamps.js'
import {
  APPROVED_CHANGE_ORDER_STATUSES,
  type ChangeOrderImpact,
  type ChangeOrderStatus,
  type ListChangeOrdersQuery,
} from './baselines.schemas.js'
import { isPrismaUniqueViolation } from './customers.repository.js'

const ALLOCATION_MAX_ATTEMPTS = 5
const APPROVED_ORDER_STATUS_SET = new Set<string>(APPROVED_CHANGE_ORDER_STATUSES)
const VALID_APPROVAL_DECISIONS = new Set<string>(['approved', 'conditional'])

export type BaselinesTxPrisma = Pick<
  Prisma.TransactionClient,
  | 'scopeBaseline'
  | 'changeOrder'
  | 'changeOrderIssue'
  | 'clientRequest'
  | 'approval'
  | 'engagement'
>

export type BaselinesRepositoryPrisma = BaselinesTxPrisma &
  Pick<PrismaClient, '$transaction'>

export type BaselinesApprovalCheckPrisma = Pick<
  Prisma.TransactionClient,
  'scopeBaseline' | 'approval'
>

export type BaselinesIssueCheckPrisma = Pick<
  Prisma.TransactionClient,
  'changeOrderIssue' | 'changeOrder'
>

export type ChangeOrderWithRelations = ChangeOrder & {
  issues: ChangeOrderIssue[]
  clientRequests: Array<{ id: string }>
}

export type UnapprovedChangeOrderIssueRecord = {
  issueId: string
  changeOrderId: string
  changeOrderNumber: number
  title: string
  status: string
}

export type ScopeBaselineCreateOutcome =
  | { kind: 'ok'; row: ScopeBaseline }
  | { kind: 'engagement_not_found' }
  | { kind: 'conflict'; reason: 'sequence_conflict' }

export type ScopeBaselineUpdateOutcome =
  | { kind: 'ok'; row: ScopeBaseline }
  | { kind: 'not_found' }
  | { kind: 'immutable'; baseline: ScopeBaseline }

export type ChangeOrderCreateOutcome =
  | { kind: 'ok'; row: ChangeOrderWithRelations }
  | { kind: 'engagement_not_found' }
  | { kind: 'baseline_not_found' }
  | { kind: 'request_not_found'; requestId: string }
  | { kind: 'request_conflict'; requestId: string }
  | { kind: 'conflict' }

export type ChangeOrderUpdateOutcome =
  | { kind: 'ok'; row: ChangeOrderWithRelations }
  | { kind: 'not_found' }
  | { kind: 'conflict' }

export type PromoteBaselineOutcome =
  | {
      kind: 'ok'
      baseline: ScopeBaseline
      changeOrder: ChangeOrderWithRelations
    }
  | { kind: 'not_found' }
  | { kind: 'already_promoted'; toBaselineId: string }
  | { kind: 'conflict' }

function dedupeStrings(values: readonly string[] | undefined): string[] {
  if (!values || values.length === 0) return []
  return [...new Set(values.map((v) => v.trim()).filter(Boolean))]
}

async function withTransaction<T>(
  prisma: BaselinesRepositoryPrisma | BaselinesTxPrisma,
  fn: (tx: BaselinesTxPrisma) => Promise<T>
): Promise<T> {
  if ('$transaction' in prisma && typeof prisma.$transaction === 'function') {
    return prisma.$transaction(async (tx) => fn(tx))
  }
  return fn(prisma)
}

async function hydrateChangeOrder(
  tx: Pick<Prisma.TransactionClient, 'changeOrderIssue' | 'clientRequest'>,
  tenantId: string,
  row: ChangeOrder
): Promise<ChangeOrderWithRelations> {
  const [issues, clientRequests] = await Promise.all([
    tx.changeOrderIssue.findMany({
      where: { tenantId, changeOrderId: row.id },
      orderBy: [{ createdAt: 'asc' }, { issueId: 'asc' }],
    }),
    tx.clientRequest.findMany({
      where: { tenantId, changeOrderId: row.id },
      select: { id: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
  ])
  return { ...row, issues, clientRequests }
}

async function allocateAndCreateScopeBaseline(
  tx: Pick<Prisma.TransactionClient, 'scopeBaseline'>,
  params: {
    id?: string
    tenantId: string
    engagementId: string
    snapshot: ScopeBaselineSnapshot
    contentHash: string
    approvalId: string | null
    createdAt: bigint
  }
): Promise<ScopeBaseline | null> {
  const baselineId = params.id ?? generateId('scopeBaseline')
  for (let attempt = 0; attempt < ALLOCATION_MAX_ATTEMPTS; attempt += 1) {
    const latest = await tx.scopeBaseline.findFirst({
      where: { tenantId: params.tenantId, engagementId: params.engagementId },
      orderBy: [{ sequence: 'desc' }],
      select: { sequence: true },
    })
    const nextSequence = (latest ? latest.sequence : 0) + 1
    try {
      return await tx.scopeBaseline.create({
        data: {
          id: baselineId,
          tenantId: params.tenantId,
          engagementId: params.engagementId,
          sequence: nextSequence,
          snapshot: params.snapshot as Prisma.InputJsonValue,
          contentHash: params.contentHash,
          approvalId: params.approvalId,
          createdAt: params.createdAt,
        },
      })
    } catch (error) {
      if (!isPrismaUniqueViolation(error)) throw error
      if (attempt === ALLOCATION_MAX_ATTEMPTS - 1) return null
    }
  }
  return null
}

export async function findEngagementForBaseline(
  tenantId: string,
  engagementId: string,
  prisma: Pick<Prisma.TransactionClient, 'engagement'> = getPrisma()
) {
  return prisma.engagement.findFirst({
    where: { id: engagementId, tenantId },
  })
}

export async function listScopeBaselines(
  tenantId: string,
  engagementId: string,
  filter: { limit: number; offset: number },
  prisma: BaselinesRepositoryPrisma = getPrisma()
): Promise<{ items: ScopeBaseline[]; totalCount: number; hasMore: boolean }> {
  const where: Prisma.ScopeBaselineWhereInput = { tenantId, engagementId }
  const [items, totalCount] = await Promise.all([
    prisma.scopeBaseline.findMany({
      where,
      orderBy: [{ sequence: 'asc' }],
      skip: filter.offset,
      take: filter.limit,
    }),
    prisma.scopeBaseline.count({ where }),
  ])
  return {
    items,
    totalCount,
    hasMore: filter.offset + items.length < totalCount,
  }
}

export async function findScopeBaselineById(
  tenantId: string,
  baselineId: string,
  prisma: Pick<Prisma.TransactionClient, 'scopeBaseline'> = getPrisma()
): Promise<ScopeBaseline | null> {
  return prisma.scopeBaseline.findFirst({
    where: { id: baselineId, tenantId },
  })
}

export async function getLatestScopeBaselineForEngagement(
  tenantId: string,
  engagementId: string,
  prisma: Pick<Prisma.TransactionClient, 'scopeBaseline'> = getPrisma()
): Promise<ScopeBaseline | null> {
  return prisma.scopeBaseline.findFirst({
    where: { tenantId, engagementId },
    orderBy: [{ sequence: 'desc' }],
  })
}

export async function createScopeBaseline(
  tenantId: string,
  engagementId: string,
  input: {
    id?: string
    snapshot: ScopeBaselineSnapshot
    contentHash: string
    approvalId?: string | null
    nowSeconds?: number
  },
  prisma: BaselinesRepositoryPrisma = getPrisma()
): Promise<ScopeBaselineCreateOutcome> {
  const createdAt = toDbUnixSeconds(input.nowSeconds ?? nowUnixSeconds())
  return withTransaction(prisma, async (tx) => {
    const engagement = await tx.engagement.findFirst({
      where: { id: engagementId, tenantId },
      select: { id: true },
    })
    if (!engagement) {
      return { kind: 'engagement_not_found' }
    }

    const row = await allocateAndCreateScopeBaseline(tx, {
      id: input.id,
      tenantId,
      engagementId,
      snapshot: input.snapshot,
      contentHash: input.contentHash,
      approvalId: input.approvalId ?? null,
      createdAt,
    })
    if (!row) {
      return { kind: 'conflict', reason: 'sequence_conflict' }
    }
    return { kind: 'ok', row }
  })
}

export async function updateScopeBaseline(
  tenantId: string,
  baselineId: string,
  input: {
    snapshot: ScopeBaselineSnapshot
    contentHash: string
  },
  prisma: BaselinesRepositoryPrisma = getPrisma()
): Promise<ScopeBaselineUpdateOutcome> {
  return withTransaction(prisma, async (tx) => {
    const existing = await tx.scopeBaseline.findFirst({
      where: { id: baselineId, tenantId },
    })
    if (!existing) {
      return { kind: 'not_found' }
    }
    if (existing.approvalId !== null) {
      return { kind: 'immutable', baseline: existing }
    }

    const row = await tx.scopeBaseline.update({
      where: { tenantId_id: { tenantId, id: baselineId } },
      data: {
        snapshot: input.snapshot as Prisma.InputJsonValue,
        contentHash: input.contentHash,
      },
    })
    return { kind: 'ok', row }
  })
}

function isMatchingBaselineApproval(
  baseline: ScopeBaseline,
  approval: Approval | undefined
): boolean {
  if (!approval) return false
  if (approval.tenantId !== baseline.tenantId) return false
  if (!VALID_APPROVAL_DECISIONS.has(approval.decision)) return false
  if (approval.subjectType === 'scope_baseline') {
    return approval.subjectId === baseline.id
  }
  return approval.subjectType === 'change_order'
}

export async function getLatestApprovedBaseline(
  prisma: BaselinesApprovalCheckPrisma,
  tenantId: string,
  engagementId: string
): Promise<ScopeBaseline | null> {
  const candidates = await prisma.scopeBaseline.findMany({
    where: { tenantId, engagementId },
    orderBy: [{ sequence: 'desc' }, { createdAt: 'desc' }],
  })
  const linked = candidates.filter(
    (baseline) => baseline.sequence >= 1 && baseline.approvalId !== null
  )
  if (linked.length === 0) return null

  const approvalIds = [...new Set(linked.map((b) => b.approvalId as string))]
  const approvals = await prisma.approval.findMany({
    where: { tenantId, id: { in: approvalIds } },
  })
  const approvalsById = new Map(approvals.map((row) => [row.id, row]))

  for (const baseline of linked) {
    const approval = approvalsById.get(baseline.approvalId as string)
    if (isMatchingBaselineApproval(baseline, approval)) {
      return baseline
    }
  }
  return null
}

export async function hasApprovedScopeBaseline(
  prisma: BaselinesApprovalCheckPrisma,
  tenantId: string,
  engagementId: string
): Promise<boolean> {
  const approved = await getLatestApprovedBaseline(
    prisma,
    tenantId,
    engagementId
  )
  return approved !== null
}

export async function listChangeOrders(
  tenantId: string,
  filter: ListChangeOrdersQuery,
  prisma: BaselinesRepositoryPrisma = getPrisma()
): Promise<{
  items: ChangeOrderWithRelations[]
  totalCount: number
  hasMore: boolean
}> {
  const where: Prisma.ChangeOrderWhereInput = {
    tenantId,
    ...(filter.engagementId ? { engagementId: filter.engagementId } : {}),
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.fromBaselineId ? { fromBaselineId: filter.fromBaselineId } : {}),
  }

  const [rows, totalCount] = await Promise.all([
    prisma.changeOrder.findMany({
      where,
      orderBy: [{ number: 'desc' }],
      skip: filter.offset,
      take: filter.limit,
    }),
    prisma.changeOrder.count({ where }),
  ])

  if (rows.length === 0) {
    return { items: [], totalCount, hasMore: false }
  }

  const orderIds = rows.map((row) => row.id)
  const [issues, requests] = await Promise.all([
    prisma.changeOrderIssue.findMany({
      where: { tenantId, changeOrderId: { in: orderIds } },
      orderBy: [{ createdAt: 'asc' }, { issueId: 'asc' }],
    }),
    prisma.clientRequest.findMany({
      where: { tenantId, changeOrderId: { in: orderIds } },
      select: { id: true, changeOrderId: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
  ])

  const issuesByOrder = new Map<string, ChangeOrderIssue[]>()
  for (const issue of issues) {
    const existing = issuesByOrder.get(issue.changeOrderId)
    if (existing) {
      existing.push(issue)
    } else {
      issuesByOrder.set(issue.changeOrderId, [issue])
    }
  }

  const requestsByOrder = new Map<string, Array<{ id: string }>>()
  for (const req of requests) {
    if (!req.changeOrderId) continue
    const existing = requestsByOrder.get(req.changeOrderId)
    if (existing) {
      existing.push({ id: req.id })
    } else {
      requestsByOrder.set(req.changeOrderId, [{ id: req.id }])
    }
  }

  const items: ChangeOrderWithRelations[] = rows.map((row) => ({
    ...row,
    issues: issuesByOrder.get(row.id) ?? [],
    clientRequests: requestsByOrder.get(row.id) ?? [],
  }))

  return {
    items,
    totalCount,
    hasMore: filter.offset + items.length < totalCount,
  }
}

export async function findChangeOrderById(
  tenantId: string,
  changeOrderId: string,
  prisma: BaselinesTxPrisma = getPrisma()
): Promise<ChangeOrderWithRelations | null> {
  const row = await prisma.changeOrder.findFirst({
    where: { id: changeOrderId, tenantId },
  })
  if (!row) return null
  return hydrateChangeOrder(prisma, tenantId, row)
}

export async function createChangeOrder(
  tenantId: string,
  input: {
    id?: string
    engagementId: string
    fromBaselineId: string
    title: string
    impact: ChangeOrderImpact
    quoteId: string | null
    issueIds?: readonly string[]
    clientRequestIds?: readonly string[]
    nowSeconds?: number
  },
  prisma: BaselinesRepositoryPrisma = getPrisma()
): Promise<ChangeOrderCreateOutcome> {
  const nowDb = toDbUnixSeconds(input.nowSeconds ?? nowUnixSeconds())
  const uniqueIssueIds = dedupeStrings(input.issueIds)
  const uniqueRequestIds = dedupeStrings(input.clientRequestIds)

  return withTransaction(prisma, async (tx) => {
    const engagement = await tx.engagement.findFirst({
      where: { id: input.engagementId, tenantId },
      select: { id: true },
    })
    if (!engagement) {
      return { kind: 'engagement_not_found' }
    }

    const fromBaseline = await tx.scopeBaseline.findFirst({
      where: {
        id: input.fromBaselineId,
        tenantId,
        engagementId: input.engagementId,
      },
      select: { id: true },
    })
    if (!fromBaseline) {
      return { kind: 'baseline_not_found' }
    }

    const matchedRequests =
      uniqueRequestIds.length > 0
        ? await tx.clientRequest.findMany({
            where: { tenantId, id: { in: uniqueRequestIds } },
            select: { id: true, engagementId: true, changeOrderId: true },
          })
        : []

    const requestsById = new Map(matchedRequests.map((req) => [req.id, req]))
    for (const reqId of uniqueRequestIds) {
      const req = requestsById.get(reqId)
      if (!req) {
        return { kind: 'request_not_found', requestId: reqId }
      }
      if (
        req.changeOrderId !== null ||
        (req.engagementId !== null && req.engagementId !== input.engagementId)
      ) {
        return { kind: 'request_conflict', requestId: reqId }
      }
    }

    const changeOrderId = input.id ?? generateId('changeOrder')
    let created: ChangeOrder | null = null
    for (let attempt = 0; attempt < ALLOCATION_MAX_ATTEMPTS; attempt += 1) {
      const latest = await tx.changeOrder.findFirst({
        where: { tenantId },
        orderBy: [{ number: 'desc' }],
        select: { number: true },
      })
      const nextNumber = (latest ? latest.number : 0) + 1
      try {
        created = await tx.changeOrder.create({
          data: {
            id: changeOrderId,
            tenantId,
            number: nextNumber,
            engagementId: input.engagementId,
            fromBaselineId: input.fromBaselineId,
            toBaselineId: null,
            title: input.title,
            impact: input.impact as Prisma.InputJsonValue,
            status: 'draft',
            quoteId: input.quoteId,
            createdAt: nowDb,
            updatedAt: nowDb,
          },
        })
        break
      } catch (error) {
        if (!isPrismaUniqueViolation(error)) throw error
        if (attempt === ALLOCATION_MAX_ATTEMPTS - 1) {
          return { kind: 'conflict' }
        }
      }
    }

    if (!created) {
      return { kind: 'conflict' }
    }

    const createdIssues: ChangeOrderIssue[] = []
    for (const issueId of uniqueIssueIds) {
      const link = await tx.changeOrderIssue.create({
        data: {
          changeOrderId: created.id,
          tenantId,
          issueId,
          createdAt: nowDb,
        },
      })
      createdIssues.push(link)
    }

    for (const req of matchedRequests) {
      await tx.clientRequest.update({
        where: { tenantId_id: { tenantId, id: req.id } },
        data: {
          changeOrderId: created.id,
          ...(req.engagementId === null
            ? { engagementId: input.engagementId }
            : {}),
          updatedAt: nowDb,
        },
      })
    }

    return {
      kind: 'ok',
      row: {
        ...created,
        issues: createdIssues,
        clientRequests: uniqueRequestIds.map((id) => ({ id })),
      },
    }
  })
}

export async function updateChangeOrder(
  tenantId: string,
  changeOrderId: string,
  patch: {
    title?: string
    impact?: ChangeOrderImpact
    status?: ChangeOrderStatus
    quoteId?: string | null
    toBaselineId?: string | null
    nowSeconds?: number
  },
  prisma: BaselinesRepositoryPrisma = getPrisma()
): Promise<ChangeOrderUpdateOutcome> {
  const nowDb = toDbUnixSeconds(patch.nowSeconds ?? nowUnixSeconds())
  try {
    return await withTransaction(prisma, async (tx) => {
      const existing = await tx.changeOrder.findFirst({
        where: { id: changeOrderId, tenantId },
        select: { id: true },
      })
      if (!existing) {
        return { kind: 'not_found' }
      }

      const data: Prisma.ChangeOrderUncheckedUpdateInput = {
        updatedAt: nowDb,
      }
      if (patch.title !== undefined) data.title = patch.title
      if (patch.impact !== undefined) {
        data.impact = patch.impact as Prisma.InputJsonValue
      }
      if (patch.status !== undefined) data.status = patch.status
      if (patch.quoteId !== undefined) data.quoteId = patch.quoteId
      if (patch.toBaselineId !== undefined) data.toBaselineId = patch.toBaselineId

      const updated = await tx.changeOrder.update({
        where: { tenantId_id: { tenantId, id: changeOrderId } },
        data,
      })
      const hydrated = await hydrateChangeOrder(tx, tenantId, updated)
      return { kind: 'ok', row: hydrated }
    })
  } catch (error) {
    if (isPrismaUniqueViolation(error)) {
      return { kind: 'conflict' }
    }
    throw error
  }
}

export async function linkChangeOrderIssues(
  tenantId: string,
  changeOrderId: string,
  issueIds: readonly string[],
  mode: 'add' | 'replace',
  nowSeconds?: number,
  prisma: BaselinesRepositoryPrisma = getPrisma()
): Promise<ChangeOrderWithRelations | null> {
  const uniqueIssueIds = dedupeStrings(issueIds)
  const nowDb = toDbUnixSeconds(nowSeconds ?? nowUnixSeconds())

  return withTransaction(prisma, async (tx) => {
    const existing = await tx.changeOrder.findFirst({
      where: { id: changeOrderId, tenantId },
    })
    if (!existing) return null

    if (mode === 'replace') {
      await tx.changeOrderIssue.deleteMany({
        where: { tenantId, changeOrderId },
      })
      for (const issueId of uniqueIssueIds) {
        await tx.changeOrderIssue.create({
          data: {
            changeOrderId,
            tenantId,
            issueId,
            createdAt: nowDb,
          },
        })
      }
    } else {
      const currentLinks = await tx.changeOrderIssue.findMany({
        where: { tenantId, changeOrderId },
        select: { issueId: true },
      })
      const existingSet = new Set(currentLinks.map((link) => link.issueId))
      for (const issueId of uniqueIssueIds) {
        if (!existingSet.has(issueId)) {
          await tx.changeOrderIssue.create({
            data: {
              changeOrderId,
              tenantId,
              issueId,
              createdAt: nowDb,
            },
          })
          existingSet.add(issueId)
        }
      }
    }

    const updated = await tx.changeOrder.update({
      where: { tenantId_id: { tenantId, id: changeOrderId } },
      data: { updatedAt: nowDb },
    })
    return hydrateChangeOrder(tx, tenantId, updated)
  })
}

export async function findValidApprovalForChangeOrder(
  tenantId: string,
  changeOrderId: string,
  subjectHash: string,
  prisma: Pick<Prisma.TransactionClient, 'approval'> = getPrisma()
): Promise<Approval | null> {
  const approvals = await prisma.approval.findMany({
    where: {
      tenantId,
      subjectType: 'change_order',
      subjectId: changeOrderId,
    },
    orderBy: [{ decidedAt: 'desc' }, { requestedAt: 'desc' }],
  })

  for (const approval of approvals) {
    if (
      VALID_APPROVAL_DECISIONS.has(approval.decision) &&
      approval.subjectHash === subjectHash
    ) {
      return approval
    }
  }
  return null
}

export async function findUnapprovedChangeOrdersForIssues(
  prisma: BaselinesIssueCheckPrisma,
  tenantId: string,
  issueIds: readonly string[]
): Promise<UnapprovedChangeOrderIssueRecord[]> {
  const uniqueIssueIds = dedupeStrings(issueIds)
  if (uniqueIssueIds.length === 0) return []

  const links = await prisma.changeOrderIssue.findMany({
    where: { tenantId, issueId: { in: uniqueIssueIds } },
    orderBy: [{ createdAt: 'asc' }],
  })
  if (links.length === 0) return []

  const orderIds = [...new Set(links.map((link) => link.changeOrderId))]
  const orders = await prisma.changeOrder.findMany({
    where: { tenantId, id: { in: orderIds } },
  })
  const unapprovedById = new Map(
    orders
      .filter((order) => !APPROVED_ORDER_STATUS_SET.has(order.status))
      .map((order) => [order.id, order])
  )

  const blockers: UnapprovedChangeOrderIssueRecord[] = []
  for (const link of links) {
    const order = unapprovedById.get(link.changeOrderId)
    if (!order) continue
    blockers.push({
      issueId: link.issueId,
      changeOrderId: order.id,
      changeOrderNumber: order.number,
      title: order.title,
      status: order.status,
    })
  }
  return blockers
}

export async function promoteChangeOrderToBaseline(
  tenantId: string,
  changeOrderId: string,
  input: {
    baselineId?: string
    snapshot: ScopeBaselineSnapshot
    contentHash: string
    approvalId?: string | null
    nowSeconds?: number
  },
  prisma: BaselinesRepositoryPrisma = getPrisma()
): Promise<PromoteBaselineOutcome> {
  const nowDb = toDbUnixSeconds(input.nowSeconds ?? nowUnixSeconds())
  return withTransaction(prisma, async (tx) => {
    const existing = await tx.changeOrder.findFirst({
      where: { id: changeOrderId, tenantId },
    })
    if (!existing) {
      return { kind: 'not_found' }
    }
    if (existing.toBaselineId !== null) {
      return { kind: 'already_promoted', toBaselineId: existing.toBaselineId }
    }

    const newBaseline = await allocateAndCreateScopeBaseline(tx, {
      id: input.baselineId,
      tenantId,
      engagementId: existing.engagementId,
      snapshot: input.snapshot,
      contentHash: input.contentHash,
      approvalId: input.approvalId ?? null,
      createdAt: nowDb,
    })
    if (!newBaseline) {
      return { kind: 'conflict' }
    }

    const updated = await tx.changeOrder.update({
      where: { tenantId_id: { tenantId, id: changeOrderId } },
      data: {
        toBaselineId: newBaseline.id,
        updatedAt: nowDb,
      },
    })
    const hydrated = await hydrateChangeOrder(tx, tenantId, updated)
    return {
      kind: 'ok',
      baseline: newBaseline,
      changeOrder: hydrated,
    }
  })
}

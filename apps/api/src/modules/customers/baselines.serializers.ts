import type { ScopeBaseline } from '../../db/generated/prisma/client.js'
import {
  hashChangeOrderSubject,
  hashScopeBaselineSubject,
  type ScopeBaselineSnapshot,
} from './kernel/hash.js'
import { fromDbUnixSeconds } from './kernel/timestamps.js'
import type { ChangeOrderWithRelations } from './baselines.repository.js'
import {
  changeOrderImpactSchema,
  EMPTY_CHANGE_ORDER_IMPACT,
  scopeBaselineSnapshotSchema,
  type ChangeOrderImpact,
  type ChangeOrderStatus,
} from './baselines.schemas.js'

export type ScopeBaselineDto = {
  object: 'projects.scope-baseline'
  id: string
  tenantId: string
  engagementId: string
  sequence: number
  snapshot: ScopeBaselineSnapshot
  contentHash: string
  subjectHash: string
  approvalId: string | null
  createdAt: number
}

export type ChangeOrderDto = {
  object: 'projects.change-order'
  id: string
  tenantId: string
  number: number
  key: string
  engagementId: string
  fromBaselineId: string
  toBaselineId: string | null
  title: string
  impact: ChangeOrderImpact
  status: ChangeOrderStatus
  quoteId: string | null
  subjectHash: string
  issueIds: string[]
  clientRequestIds: string[]
  createdAt: number
  updatedAt: number
}

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1
  if (a > b) return 1
  return 0
}

export function parseScopeBaselineSnapshot(
  raw: unknown
): ScopeBaselineSnapshot {
  const parsed = scopeBaselineSnapshotSchema.safeParse(raw)
  if (parsed.success) {
    return parsed.data
  }
  return {
    requirements: [],
    deliverables: [],
    exclusions: [],
    assumptions: [],
    priceReference: { quoteId: null },
  }
}

export function parseChangeOrderImpact(raw: unknown): ChangeOrderImpact {
  const parsed = changeOrderImpactSchema.safeParse(raw)
  if (parsed.success) {
    return parsed.data
  }
  return { ...EMPTY_CHANGE_ORDER_IMPACT }
}

export function serializeScopeBaseline(row: ScopeBaseline): ScopeBaselineDto {
  const snapshot = parseScopeBaselineSnapshot(row.snapshot)
  return {
    object: 'projects.scope-baseline',
    id: row.id,
    tenantId: row.tenantId,
    engagementId: row.engagementId,
    sequence: row.sequence,
    snapshot,
    contentHash: row.contentHash,
    subjectHash: hashScopeBaselineSubject({
      engagementId: row.engagementId,
      sequence: row.sequence,
      contentHash: row.contentHash,
    }),
    approvalId: row.approvalId,
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}

export function serializeChangeOrder(
  row: ChangeOrderWithRelations
): ChangeOrderDto {
  const impact = parseChangeOrderImpact(row.impact)
  const issueIds = [...new Set(row.issues.map((issue) => issue.issueId))].sort(
    compareCodeUnits
  )
  const clientRequestIds = [
    ...new Set(row.clientRequests.map((req) => req.id)),
  ].sort(compareCodeUnits)

  return {
    object: 'projects.change-order',
    id: row.id,
    tenantId: row.tenantId,
    number: row.number,
    key: `CO-${row.number}`,
    engagementId: row.engagementId,
    fromBaselineId: row.fromBaselineId,
    toBaselineId: row.toBaselineId,
    title: row.title,
    impact,
    status: row.status as ChangeOrderStatus,
    quoteId: row.quoteId,
    subjectHash: hashChangeOrderSubject({
      engagementId: row.engagementId,
      fromBaselineId: row.fromBaselineId,
      title: row.title,
      impact,
      quoteId: row.quoteId,
      issueIds,
    }),
    issueIds,
    clientRequestIds,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

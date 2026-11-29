import type { ZodError, ZodType } from 'zod'

import { getPrisma } from './customers-db.repository.js'
import type {
  Agreement,
  Approval,
  ChangeOrder,
  ClientRequest,
  Deliverable,
  Prisma,
  PrismaClient,
} from '../../db/generated/prisma/client.js'
import { getError, isProjectsError } from './kernel/errors.js'
import type { ScopeBaselineSnapshot } from './kernel/hash.js'
import type { ServiceResult } from './kernel/result.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
  toDbUnixSeconds,
} from './kernel/timestamps.js'
import {
  ESTIMATOR_GUIDANCE_CHECKSUM,
  ESTIMATOR_GUIDANCE_PROMPT,
  TRIAGE_GUIDANCE_CHECKSUM,
  TRIAGE_GUIDANCE_PROMPT,
  type GuidanceChecksum,
} from './ai-guidance.js'
import type { ApprovalDecision } from './approvals.schemas.js'
import {
  findChangeOrderById,
  findScopeBaselineById,
  getLatestApprovedBaseline,
} from './baselines.repository.js'
import {
  changeOrderImpactSchema,
  EDITABLE_CHANGE_ORDER_STATUSES,
  type ChangeOrderImpact,
  type ChangeOrderStatus,
} from './baselines.schemas.js'
import {
  parseChangeOrderImpact,
  parseScopeBaselineSnapshot,
  serializeChangeOrder,
  type ChangeOrderDto,
} from './baselines.serializers.js'
import {
  lookupBillingCustomersMap,
  type CustomersBilling,
  type CustomersBillingCustomer,
} from './billing.js'
import {
  listCrmRequestNotes,
  retrieveCrmRequest,
  type CustomersCrm,
} from './crm.js'
import type { DeliverableStatus } from './deliverables.schemas.js'
import {
  resolveIssuesWithAcceptance,
  resolveProject,
  resolveTenant,
  type HostIssueWithAcceptance,
} from './host-reads.js'
import { findClientRequestById } from './requests.repository.js'
import {
  CLIENT_REQUEST_CLASSIFICATIONS,
  CLIENT_REQUEST_DISPOSITIONS,
  type ClientRequestClassification,
  type ClientRequestDisposition,
} from './requests.schemas.js'
import {
  serializeClientRequest,
  type ClientRequestDto,
} from './requests.serializers.js'
import {
  aiChangeOrderImpactDraftSchema,
  aiTriageAssessmentSchema,
  runEstimateSchema,
  runTriageSchema,
  type AiChangeOrderImpactDraft,
  type AiTriageAssessment,
  type RunEstimateInput,
  type RunTriageInput,
  type TriageAcceptedDeliverable,
  type TriageAgreementSummary,
  type TriageAgreementSummaryItem,
  type TriageDeliverableStatusEntry,
  type TriageDeliverablesSummary,
  type TriageMatchedRequirement,
  type TriageWarrantyWindow,
} from './triage.schemas.js'

const ESTIMATABLE_CHANGE_ORDER_STATUSES = new Set<string>([
  'draft',
  'assessed',
])

export type TriageRequestTextSource = 'direct' | 'crm'

export type TriageCrmThreadStatus =
  | 'not_linked'
  | 'available'
  | 'partial'
  | 'unavailable'
  | 'not_found'

export type TriageRequestNoteItem = {
  id: string
  authorId: string
  kind: string
  visibility: string
  internal: boolean
  body: string
  emailSubject: string | null
  createdAt: string | number | null
}

export type TriageBaselineContext = {
  id: string
  sequence: number
  contentHash: string
  approvalId: string | null
  snapshot: ScopeBaselineSnapshot
  createdAt: number
}

export type {
  TriageAcceptedDeliverable,
  TriageAgreementSummary,
  TriageAgreementSummaryItem,
  TriageDeliverableStatusEntry,
  TriageDeliverablesSummary,
  TriageMatchedRequirement,
  TriageWarrantyWindow,
}

export type TriageContext = {
  request: {
    id: string
    number: number
    billingCustomerId: string
    engagementId: string | null
    projectId: string | null
    classification: ClientRequestClassification
    disposition: ClientRequestDisposition
    source: TriageRequestTextSource
    crmRequestId: string | null
    crmThreadStatus: TriageCrmThreadStatus
    crmUnavailableReason: string | null
    subject: string | null
    body: string | null
    notes: TriageRequestNoteItem[]
    createdAt: number
  }
  latestApprovedBaseline: TriageBaselineContext | null
  agreementSummary: TriageAgreementSummary | null
  warrantyWindow: TriageWarrantyWindow | null
  acceptedDeliverables: TriageAcceptedDeliverable[]
  deliverablesSummary: TriageDeliverablesSummary
}

export type TriageContextResult = {
  object: 'projects.triage-context'
  requestId: string
  engagementId: string | null
  prompt: string
  promptChecksum: GuidanceChecksum
  context: TriageContext
}

export type RunTriageAssessmentResult = {
  object: 'projects.client-request-triage'
  request: ClientRequestDto
  assessment: AiTriageAssessment
  promptChecksum: GuidanceChecksum
}

export type EstimatorLinkedRequestItem = {
  id: string
  number: number
  classification: ClientRequestClassification
  disposition: ClientRequestDisposition
  source: TriageRequestTextSource
  crmRequestId: string | null
  crmThreadStatus: TriageCrmThreadStatus
  crmUnavailableReason: string | null
  subject: string | null
  body: string | null
  notes: TriageRequestNoteItem[]
  aiAssessment: AiTriageAssessment | null
}

export type EstimatorLinkedIssueItem = {
  id: string
  identifier: string
  projectId: string | null
  title: string
  description: string | null
  summary: string | null
  status: string
  typeKey: string
  acceptanceCriteria: Array<{
    id: string
    description: string
    position: number
    status: string
  }>
}

export type EstimatorOpenChangeOrderItem = {
  id: string
  number: number
  key: string
  title: string
  status: ChangeOrderStatus
  fromBaselineId: string
  impact: ChangeOrderImpact
  createdAt: number
}

export type EstimatorContext = {
  changeOrder: {
    id: string
    number: number
    key: string
    engagementId: string
    fromBaselineId: string
    title: string
    status: ChangeOrderStatus
    currentImpact: ChangeOrderImpact
    createdAt: number
  }
  linkedRequests: EstimatorLinkedRequestItem[]
  linkedIssues: EstimatorLinkedIssueItem[]
  latestApprovedBaseline: TriageBaselineContext | null
  fromBaseline: TriageBaselineContext | null
  openChangeOrders: EstimatorOpenChangeOrderItem[]
  schedule: {
    engagementId: string
    engagementNumber: number
    engagementKey: string
    engagementName: string
    engagementStatus: string
    startsAt: number | null
    targetEndAt: number | null
    completedAt: number | null
    warrantyEndsAt: number | null
  } | null
}

export type EstimatorContextResult = {
  object: 'projects.estimator-context'
  changeOrderId: string
  engagementId: string
  prompt: string
  promptChecksum: GuidanceChecksum
  context: EstimatorContext
}

export type RunChangeOrderEstimateResult = {
  object: 'projects.change-order-estimate'
  changeOrder: ChangeOrderDto
  draft: AiChangeOrderImpactDraft
  promptChecksum: GuidanceChecksum
}

export interface CustomersAiRunner {
  assessClientRequest(input: {
    tenantId: string
    prompt: string
    context: TriageContext
  }): Promise<unknown>
  draftChangeOrderImpact(input: {
    tenantId: string
    prompt: string
    context: EstimatorContext
  }): Promise<unknown>
}

export interface TriageServiceDeps {
  prisma?: PrismaClient | undefined
  billing?: CustomersBilling | undefined
  crm?: CustomersCrm | undefined
  ai?: CustomersAiRunner | undefined
  now?: (() => number) | undefined
}

export interface TriageService {
  getTriageContext(
    organizationId: string,
    requestId: string
  ): Promise<ServiceResult<TriageContextResult>>
  runTriageAssessment(
    organizationId: string,
    requestId: string,
    input?: RunTriageInput
  ): Promise<ServiceResult<RunTriageAssessmentResult>>
  getEstimatorContext(
    organizationId: string,
    changeOrderId: string
  ): Promise<ServiceResult<EstimatorContextResult>>
  runChangeOrderEstimate(
    organizationId: string,
    changeOrderId: string,
    input?: RunEstimateInput
  ): Promise<ServiceResult<RunChangeOrderEstimateResult>>
}

function invalidRequestFromZod(error: ZodError) {
  const firstIssue = error.issues[0]
  const param =
    firstIssue && firstIssue.path.length > 0
      ? firstIssue.path.join('.')
      : undefined
  return getError('projects/invalid-request', {
    description: firstIssue ? firstIssue.message : 'Invalid request payload.',
    ...(param ? { param } : {}),
    details: { issues: error.issues },
  })
}

function toClassification(value: string): ClientRequestClassification {
  if ((CLIENT_REQUEST_CLASSIFICATIONS as readonly string[]).includes(value)) {
    return value as ClientRequestClassification
  }
  return 'inquiry'
}

function toDisposition(value: string): ClientRequestDisposition {
  if ((CLIENT_REQUEST_DISPOSITIONS as readonly string[]).includes(value)) {
    return value as ClientRequestDisposition
  }
  return 'pending'
}

function serializeBaselineForContext(row: {
  id: string
  sequence: number
  contentHash: string
  approvalId: string | null
  snapshot: unknown
  createdAt: bigint
}): TriageBaselineContext {
  return {
    id: row.id,
    sequence: row.sequence,
    contentHash: row.contentHash,
    approvalId: row.approvalId,
    snapshot: parseScopeBaselineSnapshot(row.snapshot),
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}

async function resolveRequestTextContent(
  crm: CustomersCrm | undefined,
  organizationId: string,
  record: ClientRequest
): Promise<{
  source: TriageRequestTextSource
  crmRequestId: string | null
  crmThreadStatus: TriageCrmThreadStatus
  crmUnavailableReason: string | null
  subject: string | null
  body: string | null
  notes: TriageRequestNoteItem[]
}> {
  if (record.crmRequestId === null) {
    return {
      source: 'direct',
      crmRequestId: null,
      crmThreadStatus: 'not_linked',
      crmUnavailableReason: null,
      subject: record.subject ?? null,
      body: record.body ?? null,
      notes: [],
    }
  }

  if (!crm) {
    return {
      source: 'crm',
      crmRequestId: record.crmRequestId,
      crmThreadStatus: 'unavailable',
      crmUnavailableReason:
        'CRM integration is not configured for this environment.',
      subject: record.subject ?? null,
      body: record.body ?? null,
      notes: [],
    }
  }

  const [crmResult, notesResult] = await Promise.all([
    retrieveCrmRequest(crm, organizationId, record.crmRequestId),
    listCrmRequestNotes(crm, organizationId, record.crmRequestId),
  ])

  if (crmResult.error !== null) {
    const status: TriageCrmThreadStatus =
      crmResult.error.code === 'projects/customers-crm-request-not-found'
        ? 'not_found'
        : 'unavailable'
    return {
      source: 'crm',
      crmRequestId: record.crmRequestId,
      crmThreadStatus: status,
      crmUnavailableReason: crmResult.error.description ?? crmResult.error.message,
      subject: record.subject ?? null,
      body: record.body ?? null,
      notes: [],
    }
  }

  if (notesResult.error !== null) {
    const status: TriageCrmThreadStatus =
      notesResult.error.code === 'projects/customers-crm-request-not-found'
        ? 'not_found'
        : 'partial'
    return {
      source: 'crm',
      crmRequestId: record.crmRequestId,
      crmThreadStatus: status,
      crmUnavailableReason:
        notesResult.error.description ?? notesResult.error.message,
      subject: crmResult.data.subject,
      body: record.body ?? null,
      notes: [],
    }
  }

  return {
    source: 'crm',
    crmRequestId: record.crmRequestId,
    crmThreadStatus: 'available',
    crmUnavailableReason: null,
    subject: crmResult.data.subject,
    body: record.body ?? null,
    notes: notesResult.data.map((note) => ({
      id: note.id,
      authorId: note.authorId,
      kind: note.kind,
      visibility: note.visibility,
      internal: note.internal,
      body: note.body,
      emailSubject: note.emailSubject ?? null,
      createdAt: note.createdAt ?? null,
    })),
  }
}

function parseAiRunnerOutput<T>(
  raw: unknown,
  schema: ZodType<T>,
  label: string
): ServiceResult<T> {
  let candidate: unknown = raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) {
      return {
        data: null,
        error: getError('projects/customers-ai-invalid-output', {
          description: `AI ${label} output was empty.`,
        }),
      }
    }
    try {
      candidate = JSON.parse(trimmed)
    } catch {
      return {
        data: null,
        error: getError('projects/customers-ai-invalid-output', {
          description: `AI ${label} output is not valid JSON.`,
        }),
      }
    }
  }

  const parsed = schema.safeParse(candidate)
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]
    const param =
      firstIssue && firstIssue.path.length > 0
        ? firstIssue.path.join('.')
        : undefined
    return {
      data: null,
      error: getError('projects/customers-ai-invalid-output', {
        ...(param ? { param } : {}),
        description: firstIssue
          ? firstIssue.message
          : `AI ${label} output failed strict schema validation.`,
        details: { issues: parsed.error.issues },
      }),
    }
  }

  return { data: parsed.data, error: null }
}

/**
 * Normalizes an `AiChangeOrderImpactDraft` into the canonical `ChangeOrderImpact`
 * shape stored in `ChangeOrder.impact` so `parseChangeOrderImpact` and approval
 * subject hashing remain consistent across the change-order lifecycle.
 */
function toPersistedChangeOrderImpact(
  draft: AiChangeOrderImpactDraft
): ChangeOrderImpact {
  const direct = changeOrderImpactSchema.safeParse(draft)
  if (direct.success) {
    return direct.data
  }
  return changeOrderImpactSchema.parse({
    scopeChanges: draft.scopeChanges,
    scheduleImpact: draft.scheduleImpact,
    effortEstimate: draft.effortEstimate
      ? {
          low: draft.effortEstimate.low,
          high: draft.effortEstimate.high,
          unit: draft.effortEstimate.unit,
        }
      : null,
    risks: draft.risks,
    dependenciesOnClient: draft.dependenciesOnClient,
    openQuestions: draft.openQuestions,
  })
}

function formatOpenChangeOrder(row: ChangeOrder): EstimatorOpenChangeOrderItem {
  return {
    id: row.id,
    number: row.number,
    key: `CO-${row.number}`,
    title: row.title,
    status: row.status as ChangeOrderStatus,
    fromBaselineId: row.fromBaselineId,
    impact: parseChangeOrderImpact(row.impact),
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}

function emptyDeliverablesSummary(): TriageDeliverablesSummary {
  return {
    total: 0,
    accepted: 0,
    rejected: 0,
    pending: 0,
    deliverables: [],
  }
}

function sortAndSerializeAgreements(
  rows: readonly Agreement[]
): TriageAgreementSummaryItem[] {
  const rankStatus = (status: string): number => {
    if (status === 'executed') return 0
    if (status === 'sent') return 1
    return 2
  }

  return [...rows]
    .sort((left, right) => {
      const rankDiff = rankStatus(left.status) - rankStatus(right.status)
      if (rankDiff !== 0) return rankDiff
      const leftExecuted = left.executedAt ?? -1n
      const rightExecuted = right.executedAt ?? -1n
      if (leftExecuted !== rightExecuted) {
        return rightExecuted > leftExecuted ? 1 : -1
      }
      return right.number - left.number
    })
    .map((row) => ({
      id: row.id,
      number: row.number,
      type: row.type,
      title: row.title,
      status: row.status,
      effectiveAt: nullableFromDbUnixSeconds(row.effectiveAt),
      expiresAt: nullableFromDbUnixSeconds(row.expiresAt),
    }))
}

function pickPreferredApproval(
  current: Approval | undefined,
  candidate: Approval
): Approval {
  if (!current) return candidate
  const currentDecided = current.decision !== 'pending' ? 1 : 0
  const candidateDecided = candidate.decision !== 'pending' ? 1 : 0
  if (candidateDecided !== currentDecided) {
    return candidateDecided > currentDecided ? candidate : current
  }
  const currentTime = current.decidedAt ?? current.requestedAt
  const candidateTime = candidate.decidedAt ?? candidate.requestedAt
  return candidateTime > currentTime ? candidate : current
}

async function resolveDeliverableApprovalMaps(
  prisma: PrismaClient,
  tenantId: string,
  deliverables: readonly Deliverable[]
): Promise<{
  byId: Map<string, Approval>
  bySubjectId: Map<string, Approval>
}> {
  const approvalIds = [
    ...new Set(
      deliverables
        .map((row) => row.acceptanceApprovalId)
        .filter((id): id is string => id !== null)
    ),
  ]
  const unlinkedDeliverableIds = [
    ...new Set(
      deliverables
        .filter((row) => row.acceptanceApprovalId === null)
        .map((row) => row.id)
    ),
  ]

  const [explicitApprovals, subjectApprovals] = await Promise.all([
    approvalIds.length > 0
      ? prisma.approval.findMany({
          where: {
            tenantId,
            id: { in: approvalIds },
          },
        })
      : Promise.resolve([]),
    unlinkedDeliverableIds.length > 0
      ? prisma.approval.findMany({
          where: {
            tenantId,
            subjectType: 'deliverable',
            subjectId: { in: unlinkedDeliverableIds },
          },
        })
      : Promise.resolve([]),
  ])

  const byId = new Map<string, Approval>()
  for (const approval of explicitApprovals) {
    byId.set(approval.id, approval)
  }

  const bySubjectId = new Map<string, Approval>()
  for (const approval of subjectApprovals) {
    bySubjectId.set(
      approval.subjectId,
      pickPreferredApproval(bySubjectId.get(approval.subjectId), approval)
    )
  }

  return { byId, bySubjectId }
}

function normalizeExceptionsText(raw: string | null | undefined): string | null {
  if (!raw) return null
  return raw.trim().length > 0 ? raw : null
}

function matchBaselineRequirementsForDeliverable(
  row: Deliverable,
  snapshot: ScopeBaselineSnapshot | null,
  hostIssueById: ReadonlyMap<string, HostIssueWithAcceptance>,
  matchesBaselineDeliverable: boolean
): TriageMatchedRequirement[] {
  if (!snapshot || snapshot.requirements.length === 0) {
    return []
  }

  const compatibleRequirements = snapshot.requirements.filter((req) => {
    const issue = hostIssueById.get(req.issueId)
    if (!issue) return true
    if (issue.projectId !== null && issue.projectId !== row.projectId) {
      return false
    }
    if (
      row.releaseId !== null &&
      issue.releaseId !== null &&
      issue.releaseId !== row.releaseId
    ) {
      return false
    }
    if (
      row.goalId !== null &&
      issue.goalId !== null &&
      issue.goalId !== row.goalId
    ) {
      return false
    }
    return true
  })

  if (row.releaseId !== null || row.goalId !== null) {
    const explicitMatches = compatibleRequirements.filter((req) => {
      const issue = hostIssueById.get(req.issueId)
      if (!issue) return false
      const releaseMatch =
        row.releaseId !== null && issue.releaseId === row.releaseId
      const goalMatch = row.goalId !== null && issue.goalId === row.goalId
      return releaseMatch || goalMatch
    })
    if (explicitMatches.length > 0) {
      return explicitMatches.map((req) => ({
        issueId: req.issueId,
        title: req.title,
        acceptance: [...req.acceptance],
      }))
    }
  }

  if (matchesBaselineDeliverable || snapshot.deliverables.length === 0) {
    return compatibleRequirements.map((req) => ({
      issueId: req.issueId,
      title: req.title,
      acceptance: [...req.acceptance],
    }))
  }

  return []
}

function hasUnmetRequirementCriteria(
  matchedRequirements: readonly TriageMatchedRequirement[],
  hostIssueById: ReadonlyMap<string, HostIssueWithAcceptance>
): boolean {
  return matchedRequirements.some((req) => {
    const issue = hostIssueById.get(req.issueId)
    if (!issue || issue.acceptanceCriteria.length === 0) {
      return false
    }
    return issue.acceptanceCriteria.some(
      (criterion) =>
        criterion.status !== 'passed' && criterion.status !== 'waived'
    )
  })
}

async function buildDeliverablesContext(
  prisma: PrismaClient,
  tenantId: string,
  deliverableRows: readonly Deliverable[],
  latestApprovedBaseline: TriageBaselineContext | null
): Promise<{
  acceptedDeliverables: TriageAcceptedDeliverable[]
  deliverablesSummary: TriageDeliverablesSummary
}> {
  if (deliverableRows.length === 0) {
    return {
      acceptedDeliverables: [],
      deliverablesSummary: emptyDeliverablesSummary(),
    }
  }

  const snapshot = latestApprovedBaseline?.snapshot ?? null
  const baselineIssueIds = snapshot
    ? [...new Set(snapshot.requirements.map((req) => req.issueId))]
    : []

  const [approvalMaps, hostIssues] = await Promise.all([
    resolveDeliverableApprovalMaps(prisma, tenantId, deliverableRows),
    baselineIssueIds.length > 0
      ? resolveIssuesWithAcceptance(tenantId, baselineIssueIds, prisma)
      : Promise.resolve([]),
  ])

  const hostIssueById = new Map<string, HostIssueWithAcceptance>()
  for (const issue of hostIssues) {
    hostIssueById.set(issue.id, issue)
  }

  const acceptedDeliverables: TriageAcceptedDeliverable[] = []
  const statusEntries: TriageDeliverableStatusEntry[] = []
  let acceptedCount = 0
  let rejectedCount = 0
  let pendingCount = 0

  for (const row of deliverableRows) {
    const status = row.status as DeliverableStatus
    const approval =
      row.acceptanceApprovalId !== null
        ? (approvalMaps.byId.get(row.acceptanceApprovalId) ?? null)
        : (approvalMaps.bySubjectId.get(row.id) ?? null)
    const acceptanceDecision = approval
      ? (approval.decision as ApprovalDecision)
      : null
    const acceptanceExceptions = normalizeExceptionsText(approval?.exceptions)

    statusEntries.push({
      id: row.id,
      name: row.name,
      status,
      projectId: row.projectId,
      goalId: row.goalId ?? null,
      releaseId: row.releaseId ?? null,
      acceptanceApprovalId: row.acceptanceApprovalId ?? approval?.id ?? null,
      acceptanceDecision,
    })

    if (status === 'accepted') {
      acceptedCount += 1
      const normalizedName = row.name.trim().toLowerCase()
      const matchesBaselineDeliverable =
        snapshot !== null &&
        snapshot.deliverables.some(
          (entry) =>
            entry.id === row.id ||
            entry.name.trim().toLowerCase() === normalizedName
        )
      const matchedRequirements = matchBaselineRequirementsForDeliverable(
        row,
        snapshot,
        hostIssueById,
        matchesBaselineDeliverable
      )
      const matchesBaseline =
        snapshot !== null &&
        (matchesBaselineDeliverable || matchedRequirements.length > 0)
      const hasUnmetCriteria = hasUnmetRequirementCriteria(
        matchedRequirements,
        hostIssueById
      )
      const baselineCriteriaMet =
        acceptanceDecision === 'approved' &&
        acceptanceExceptions === null &&
        matchesBaseline &&
        !hasUnmetCriteria

      acceptedDeliverables.push({
        id: row.id,
        name: row.name,
        status,
        projectId: row.projectId,
        goalId: row.goalId ?? null,
        releaseId: row.releaseId ?? null,
        acceptanceApprovalId: row.acceptanceApprovalId ?? approval?.id ?? null,
        acceptanceDecision,
        acceptanceExceptions,
        baselineCriteriaMet,
        matchedRequirements,
      })
    } else if (status === 'rejected') {
      rejectedCount += 1
    } else {
      pendingCount += 1
    }
  }

  return {
    acceptedDeliverables,
    deliverablesSummary: {
      total: deliverableRows.length,
      accepted: acceptedCount,
      rejected: rejectedCount,
      pending: pendingCount,
      deliverables: statusEntries,
    },
  }
}

function appendWarrantyDenialReasoning(
  existingReasoning: string,
  reasons: readonly string[]
): string {
  const suffix = ` Warranty not applicable — recommending change_order: ${reasons.join(' ')}`
  const maxLength = 4000
  if (existingReasoning.length + suffix.length <= maxLength) {
    return `${existingReasoning}${suffix}`
  }
  const availablePrefix = Math.max(0, maxLength - suffix.length - 3)
  const prefix =
    availablePrefix > 0
      ? `${existingReasoning.slice(0, availablePrefix).trimEnd()}...`
      : ''
  return `${prefix}${suffix}`.slice(0, maxLength)
}

function formatUnmetDeliverableCriteriaReason(
  deliverables: readonly TriageAcceptedDeliverable[]
): string {
  const details = deliverables.map((deliverable) => {
    if (deliverable.acceptanceExceptions) {
      return `${deliverable.name}: accepted (${deliverable.acceptanceDecision ?? 'unknown'}) with exceptions: ${deliverable.acceptanceExceptions}`
    }
    if (deliverable.acceptanceDecision !== 'approved') {
      return `${deliverable.name}: acceptance decision is ${deliverable.acceptanceDecision ?? 'missing'}`
    }
    return `${deliverable.name}: baseline acceptance criteria were not met`
  })
  return `Baseline acceptance criteria were not met when accepted (${details.join('; ')}).`
}

function explainMissingWarrantyCriteria(
  assessment: AiTriageAssessment,
  context: TriageContext
): string[] {
  const reasons: string[] = []

  if (assessment.classification !== 'defect') {
    reasons.push(
      `Warranty applies only to defects, not ${assessment.classification} requests.`
    )
  }

  if (context.warrantyWindow === null) {
    reasons.push('Engagement warranty window could not be verified.')
  } else if (context.warrantyWindow.withinWarranty === false) {
    reasons.push(
      `Evaluated timestamp (${context.warrantyWindow.evaluatedAt}) is outside the warranty window ending at ${context.warrantyWindow.warrantyEndsAt}.`
    )
  } else if (context.warrantyWindow.withinWarranty === null) {
    reasons.push('Engagement has no configured warranty end date.')
  }

  if (context.deliverablesSummary.total === 0) {
    reasons.push(
      'No accepted deliverable meeting baseline acceptance criteria exists on this engagement.'
    )
    return reasons
  }

  if (context.acceptedDeliverables.length === 0) {
    reasons.push(
      `No deliverable has been accepted yet (${context.deliverablesSummary.pending} pending, ${context.deliverablesSummary.rejected} rejected).`
    )
    return reasons
  }

  if (context.latestApprovedBaseline === null) {
    reasons.push(
      'No approved scope baseline exists to confirm baseline acceptance criteria.'
    )
    return reasons
  }

  const requirementIds = assessment.matchedRequirementIds
  if (requirementIds.length > 0) {
    const uncoveredIds = requirementIds.filter(
      (reqId) =>
        !context.acceptedDeliverables.some(
          (deliverable) =>
            deliverable.baselineCriteriaMet &&
            deliverable.matchedRequirements.some((req) => req.issueId === reqId)
        )
    )
    if (uncoveredIds.length === 0) {
      return reasons
    }

    const matchedDeliverables = context.acceptedDeliverables.filter(
      (deliverable) =>
        deliverable.matchedRequirements.some((req) =>
          requirementIds.includes(req.issueId)
        )
    )
    if (matchedDeliverables.length === 0) {
      reasons.push(
        `No accepted deliverable covers matched baseline requirement(s): ${requirementIds.join(', ')}.`
      )
      return reasons
    }

    const missingAcceptedIds = requirementIds.filter(
      (reqId) =>
        !context.acceptedDeliverables.some((deliverable) =>
          deliverable.matchedRequirements.some((req) => req.issueId === reqId)
        )
    )
    const anyMatchedMet = matchedDeliverables.some(
      (deliverable) => deliverable.baselineCriteriaMet
    )

    if (!anyMatchedMet) {
      reasons.push(formatUnmetDeliverableCriteriaReason(matchedDeliverables))
    }

    if (missingAcceptedIds.length > 0) {
      reasons.push(
        `No accepted deliverable covers matched baseline requirement(s): ${missingAcceptedIds.join(', ')}.`
      )
    }

    if (anyMatchedMet) {
      const failedMatchedDeliverables = matchedDeliverables.filter(
        (deliverable) =>
          !deliverable.baselineCriteriaMet &&
          deliverable.matchedRequirements.some((req) =>
            uncoveredIds.includes(req.issueId)
          )
      )
      if (failedMatchedDeliverables.length > 0) {
        reasons.push(
          formatUnmetDeliverableCriteriaReason(failedMatchedDeliverables)
        )
      }
    }

    return reasons
  }

  if (
    !context.acceptedDeliverables.some(
      (deliverable) => deliverable.baselineCriteriaMet
    )
  ) {
    reasons.push(
      formatUnmetDeliverableCriteriaReason(context.acceptedDeliverables)
    )
  }

  return reasons
}

function normalizeWarrantyRecommendation(
  assessment: AiTriageAssessment,
  context: TriageContext
): AiTriageAssessment {
  if (assessment.recommendedDisposition !== 'warranty') {
    return assessment
  }
  const reasons = explainMissingWarrantyCriteria(assessment, context)
  if (reasons.length === 0) {
    return assessment
  }
  return {
    ...assessment,
    recommendedDisposition: 'change_order',
    reasoning: appendWarrantyDenialReasoning(assessment.reasoning, reasons),
  }
}

export function createTriageService(
  deps: TriageServiceDeps = {}
): TriageService {
  const db = (): PrismaClient => deps.prisma ?? getPrisma()
  const now = (): number => (deps.now ? deps.now() : nowUnixSeconds())

  async function buildTriageContext(
    organizationId: string,
    requestId: string
  ): Promise<
    ServiceResult<{
      tenantId: string
      existing: ClientRequest
      result: TriageContextResult
    }>
  > {
    const prisma = db()
    const tenant = await resolveTenant(organizationId, prisma)
    if (!tenant) {
      return { data: null, error: getError('projects/tenant-not-found') }
    }

    const existing = await findClientRequestById(prisma, tenant.id, requestId)
    if (!existing) {
      return {
        data: null,
        error: getError('projects/customers-request-not-found', {
          param: 'requestId',
          details: { requestId },
        }),
      }
    }

    const requestText = await resolveRequestTextContent(
      deps.crm,
      organizationId,
      existing
    )

    let latestApprovedBaseline: TriageBaselineContext | null = null
    let engagement: Awaited<ReturnType<typeof prisma.engagement.findFirst>> =
      null
    let engagementAgreements: TriageAgreementSummaryItem[] = []
    let deliverablesContext: {
      acceptedDeliverables: TriageAcceptedDeliverable[]
      deliverablesSummary: TriageDeliverablesSummary
    } = {
      acceptedDeliverables: [],
      deliverablesSummary: emptyDeliverablesSummary(),
    }

    if (existing.engagementId !== null) {
      const [
        foundEngagement,
        approvedBaseline,
        foundAgreements,
        foundDeliverables,
      ] = await Promise.all([
        prisma.engagement.findFirst({
          where: { id: existing.engagementId, tenantId: tenant.id },
        }),
        getLatestApprovedBaseline(prisma, tenant.id, existing.engagementId),
        prisma.agreement.findMany({
          where: {
            tenantId: tenant.id,
            engagementId: existing.engagementId,
            status: { in: ['executed', 'sent'] },
          },
          orderBy: [{ number: 'desc' }],
        }),
        prisma.deliverable.findMany({
          where: {
            tenantId: tenant.id,
            engagementId: existing.engagementId,
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        }),
      ])
      engagement = foundEngagement
      if (approvedBaseline) {
        latestApprovedBaseline = serializeBaselineForContext(approvedBaseline)
      }
      if (engagement !== null) {
        engagementAgreements = sortAndSerializeAgreements(foundAgreements)
        deliverablesContext = await buildDeliverablesContext(
          prisma,
          tenant.id,
          foundDeliverables,
          latestApprovedBaseline
        )
      }
    }

    const evaluatedAt = now()
    const warrantyEndsAt = engagement
      ? nullableFromDbUnixSeconds(engagement.warrantyEndsAt)
      : null
    const coverageNotes = engagement ? (engagement.coverageNotes ?? null) : null

    const context: TriageContext = {
      request: {
        id: existing.id,
        number: existing.number,
        billingCustomerId: existing.billingCustomerId,
        engagementId: existing.engagementId,
        projectId: existing.projectId,
        classification: toClassification(existing.classification),
        disposition: toDisposition(existing.disposition),
        source: requestText.source,
        crmRequestId: requestText.crmRequestId,
        crmThreadStatus: requestText.crmThreadStatus,
        crmUnavailableReason: requestText.crmUnavailableReason,
        subject: requestText.subject,
        body: requestText.body,
        notes: requestText.notes,
        createdAt: fromDbUnixSeconds(existing.createdAt),
      },
      latestApprovedBaseline,
      agreementSummary: engagement
        ? {
            engagementId: engagement.id,
            engagementNumber: engagement.number,
            engagementKey: `ENG-${engagement.number}`,
            engagementName: engagement.name,
            engagementType: engagement.type,
            engagementStatus: engagement.status,
            coverageNotes,
            agreements: engagementAgreements,
          }
        : null,
      warrantyWindow: engagement
        ? {
            completedAt: nullableFromDbUnixSeconds(engagement.completedAt),
            warrantyEndsAt,
            withinWarranty:
              warrantyEndsAt !== null ? evaluatedAt <= warrantyEndsAt : null,
            evaluatedAt,
            coverageNotes,
          }
        : null,
      acceptedDeliverables: deliverablesContext.acceptedDeliverables,
      deliverablesSummary: deliverablesContext.deliverablesSummary,
    }

    return {
      data: {
        tenantId: tenant.id,
        existing,
        result: {
          object: 'projects.triage-context',
          requestId: existing.id,
          engagementId: existing.engagementId,
          prompt: TRIAGE_GUIDANCE_PROMPT,
          promptChecksum: TRIAGE_GUIDANCE_CHECKSUM,
          context,
        },
      },
      error: null,
    }
  }

  async function buildEstimatorContext(
    organizationId: string,
    changeOrderId: string
  ): Promise<
    ServiceResult<{
      tenantId: string
      existing: NonNullable<Awaited<ReturnType<typeof findChangeOrderById>>>
      result: EstimatorContextResult
    }>
  > {
    const prisma = db()
    const tenant = await resolveTenant(organizationId, prisma)
    if (!tenant) {
      return { data: null, error: getError('projects/tenant-not-found') }
    }

    const existing = await findChangeOrderById(tenant.id, changeOrderId, prisma)
    if (!existing) {
      return {
        data: null,
        error: getError('projects/customers-change-order-not-found', {
          param: 'changeOrderId',
          details: { changeOrderId },
        }),
      }
    }

    const issueIds = existing.issues.map((item) => item.issueId)

    const [
      engagement,
      approvedBaseline,
      fromBaselineRow,
      linkedRequestsRows,
      linkedIssuesRows,
      openOrderRows,
    ] = await Promise.all([
      prisma.engagement.findFirst({
        where: { id: existing.engagementId, tenantId: tenant.id },
      }),
      getLatestApprovedBaseline(prisma, tenant.id, existing.engagementId),
      findScopeBaselineById(tenant.id, existing.fromBaselineId, prisma),
      prisma.clientRequest.findMany({
        where: { tenantId: tenant.id, changeOrderId: existing.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      resolveIssuesWithAcceptance(tenant.id, issueIds, prisma),
      prisma.changeOrder.findMany({
        where: {
          tenantId: tenant.id,
          engagementId: existing.engagementId,
          status: { in: [...EDITABLE_CHANGE_ORDER_STATUSES] },
        },
        orderBy: [{ number: 'asc' }],
      }),
    ])

    const linkedRequests: EstimatorLinkedRequestItem[] = await Promise.all(
      linkedRequestsRows.map(async (reqRow) => {
        const text = await resolveRequestTextContent(
          deps.crm,
          organizationId,
          reqRow
        )
        const parsedAssessment = aiTriageAssessmentSchema.safeParse(
          reqRow.aiAssessment
        )
        return {
          id: reqRow.id,
          number: reqRow.number,
          classification: toClassification(reqRow.classification),
          disposition: toDisposition(reqRow.disposition),
          source: text.source,
          crmRequestId: text.crmRequestId,
          crmThreadStatus: text.crmThreadStatus,
          crmUnavailableReason: text.crmUnavailableReason,
          subject: text.subject,
          body: text.body,
          notes: text.notes,
          aiAssessment: parsedAssessment.success ? parsedAssessment.data : null,
        }
      })
    )

    const linkedIssues: EstimatorLinkedIssueItem[] = linkedIssuesRows.map(
      (issue) => ({
        id: issue.id,
        identifier: issue.identifier,
        projectId: issue.projectId,
        title: issue.title,
        description: issue.description,
        summary: issue.summary,
        status: issue.status,
        typeKey: issue.typeKey,
        acceptanceCriteria: issue.acceptanceCriteria.map((criterion) => ({
          id: criterion.id,
          description: criterion.description,
          position: criterion.position,
          status: criterion.status,
        })),
      })
    )

    const openChangeOrders = openOrderRows
      .filter((order) => order.id !== existing.id)
      .map(formatOpenChangeOrder)

    const context: EstimatorContext = {
      changeOrder: {
        id: existing.id,
        number: existing.number,
        key: `CO-${existing.number}`,
        engagementId: existing.engagementId,
        fromBaselineId: existing.fromBaselineId,
        title: existing.title,
        status: existing.status as ChangeOrderStatus,
        currentImpact: parseChangeOrderImpact(existing.impact),
        createdAt: fromDbUnixSeconds(existing.createdAt),
      },
      linkedRequests,
      linkedIssues,
      latestApprovedBaseline: approvedBaseline
        ? serializeBaselineForContext(approvedBaseline)
        : null,
      fromBaseline: fromBaselineRow
        ? serializeBaselineForContext(fromBaselineRow)
        : null,
      openChangeOrders,
      schedule: engagement
        ? {
            engagementId: engagement.id,
            engagementNumber: engagement.number,
            engagementKey: `ENG-${engagement.number}`,
            engagementName: engagement.name,
            engagementStatus: engagement.status,
            startsAt: nullableFromDbUnixSeconds(engagement.startsAt),
            targetEndAt: nullableFromDbUnixSeconds(engagement.targetEndAt),
            completedAt: nullableFromDbUnixSeconds(engagement.completedAt),
            warrantyEndsAt: nullableFromDbUnixSeconds(
              engagement.warrantyEndsAt
            ),
          }
        : null,
    }

    return {
      data: {
        tenantId: tenant.id,
        existing,
        result: {
          object: 'projects.estimator-context',
          changeOrderId: existing.id,
          engagementId: existing.engagementId,
          prompt: ESTIMATOR_GUIDANCE_PROMPT,
          promptChecksum: ESTIMATOR_GUIDANCE_CHECKSUM,
          context,
        },
      },
      error: null,
    }
  }

  async function serializeUpdatedClientRequest(
    organizationId: string,
    tenantId: string,
    record: ClientRequest
  ): Promise<ClientRequestDto> {
    const prisma = db()
    const project = record.projectId
      ? await resolveProject(tenantId, record.projectId, prisma)
      : null
    let customer: CustomersBillingCustomer | null = null
    if (deps.billing) {
      const lookup = await lookupBillingCustomersMap(
        deps.billing,
        organizationId,
        [record.billingCustomerId]
      )
      if (lookup.error === null) {
        customer = lookup.data.get(record.billingCustomerId) ?? null
      }
    }
    return serializeClientRequest(record, { customer, project })
  }

  return {
    async getTriageContext(organizationId, requestId) {
      const built = await buildTriageContext(organizationId, requestId)
      if (built.error !== null) {
        return built
      }
      return { data: built.data.result, error: null }
    },

    async runTriageAssessment(organizationId, requestId, rawInput) {
      const parsedInput = runTriageSchema.safeParse(rawInput ?? {})
      if (!parsedInput.success) {
        return { data: null, error: invalidRequestFromZod(parsedInput.error) }
      }

      const built = await buildTriageContext(organizationId, requestId)
      if (built.error !== null) {
        return built
      }

      const { tenantId, existing, result: contextResult } = built.data
      let rawAssessment: AiTriageAssessment

      if (parsedInput.data.assessment !== undefined) {
        rawAssessment = parsedInput.data.assessment
      } else {
        if (!deps.ai) {
          return {
            data: null,
            error: getError('projects/customers-ai-unavailable', {
              description:
                'No AI runner is configured to execute client request triage.',
            }),
          }
        }

        let rawOutput: unknown
        try {
          rawOutput = await deps.ai.assessClientRequest({
            tenantId,
            prompt: TRIAGE_GUIDANCE_PROMPT,
            context: contextResult.context,
          })
        } catch (error) {
          if (isProjectsError(error)) {
            return { data: null, error }
          }
          return {
            data: null,
            error: getError('projects/customers-ai-unavailable', {
              description:
                'AI triage runner failed while assessing the client request.',
            }),
          }
        }

        const validated = parseAiRunnerOutput(
          rawOutput,
          aiTriageAssessmentSchema,
          'triage'
        )
        if (validated.error !== null) {
          return validated
        }
        rawAssessment = validated.data
      }

      const assessment = normalizeWarrantyRecommendation(
        rawAssessment,
        contextResult.context
      )

      // D08 invariant: persist ONLY aiAssessment and updatedAt; never mutate
      // disposition, decidedByUserId, decidedAt, or any Approval record.
      const prisma = db()
      const updated = await prisma.clientRequest.update({
        where: {
          tenantId_id: {
            tenantId,
            id: existing.id,
          },
        },
        data: {
          aiAssessment: assessment as Prisma.InputJsonValue,
          updatedAt: toDbUnixSeconds(now()),
        },
      })

      const requestDto = await serializeUpdatedClientRequest(
        organizationId,
        tenantId,
        updated
      )

      return {
        data: {
          object: 'projects.client-request-triage',
          request: requestDto,
          assessment,
          promptChecksum: TRIAGE_GUIDANCE_CHECKSUM,
        },
        error: null,
      }
    },

    async getEstimatorContext(organizationId, changeOrderId) {
      const built = await buildEstimatorContext(organizationId, changeOrderId)
      if (built.error !== null) {
        return built
      }
      return { data: built.data.result, error: null }
    },

    async runChangeOrderEstimate(organizationId, changeOrderId, rawInput) {
      const parsedInput = runEstimateSchema.safeParse(rawInput ?? {})
      if (!parsedInput.success) {
        return { data: null, error: invalidRequestFromZod(parsedInput.error) }
      }

      const built = await buildEstimatorContext(organizationId, changeOrderId)
      if (built.error !== null) {
        return built
      }

      const { tenantId, existing, result: contextResult } = built.data
      if (
        !ESTIMATABLE_CHANGE_ORDER_STATUSES.has(existing.status) ||
        existing.toBaselineId !== null
      ) {
        return {
          data: null,
          error: getError('projects/customers-conflict', {
            param: 'status',
            description: `ChangeOrder cannot be estimated in status '${existing.status}'. Only 'draft' or 'assessed' change orders can be estimated.`,
            details: {
              changeOrderId: existing.id,
              status: existing.status,
              toBaselineId: existing.toBaselineId,
            },
          }),
        }
      }

      let draft: AiChangeOrderImpactDraft
      if (parsedInput.data.draft !== undefined) {
        draft = parsedInput.data.draft
      } else {
        if (!deps.ai) {
          return {
            data: null,
            error: getError('projects/customers-ai-unavailable', {
              description:
                'No AI runner is configured to draft change order impact.',
            }),
          }
        }

        let rawOutput: unknown
        try {
          rawOutput = await deps.ai.draftChangeOrderImpact({
            tenantId,
            prompt: ESTIMATOR_GUIDANCE_PROMPT,
            context: contextResult.context,
          })
        } catch (error) {
          if (isProjectsError(error)) {
            return { data: null, error }
          }
          return {
            data: null,
            error: getError('projects/customers-ai-unavailable', {
              description:
                'AI estimator runner failed while drafting change order impact.',
            }),
          }
        }

        const validated = parseAiRunnerOutput(
          rawOutput,
          aiChangeOrderImpactDraftSchema,
          'estimator'
        )
        if (validated.error !== null) {
          return validated
        }
        draft = validated.data
      }

      // D08 invariant: store draft ONLY in ChangeOrder.impact (advancing
      // 'draft' -> 'assessed' at most); never set quoteId, money, sent, or approved.
      const prisma = db()
      const persistedImpact = toPersistedChangeOrderImpact(draft)
      const updated = await prisma.changeOrder.update({
        where: {
          tenantId_id: {
            tenantId,
            id: existing.id,
          },
        },
        data: {
          impact: persistedImpact as Prisma.InputJsonValue,
          ...(existing.status === 'draft' ? { status: 'assessed' } : {}),
          updatedAt: toDbUnixSeconds(now()),
        },
      })

      const hydrated =
        (await findChangeOrderById(tenantId, existing.id, prisma)) ?? {
          ...updated,
          issues: existing.issues,
          clientRequests: existing.clientRequests,
        }

      return {
        data: {
          object: 'projects.change-order-estimate',
          changeOrder: serializeChangeOrder(hydrated),
          draft,
          promptChecksum: ESTIMATOR_GUIDANCE_CHECKSUM,
        },
        error: null,
      }
    },
  }
}

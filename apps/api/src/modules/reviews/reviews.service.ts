import { createHash } from 'node:crypto'
import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  resolveEnabledTenant,
  type ServiceResult,
} from '../delivery/delivery.service.js'
import {
  listExecutionIdsForFindings,
  retrieveBriefForReview,
  retrieveExecutionForReview,
  retrieveRunForReview,
  retrieveVerificationForReview,
} from '../delivery/delivery.review-source.js'
import { createTask, deleteTask, retrieveTask } from '../run-tasks/index.js'
import {
  executionReviewSchema,
  findingRemediationSchema,
  reportWorkClassificationSchema,
  reviewFindingSchema,
  type BindExecutionToCorrectionInput,
  type BindExecutionToCorrectionResult,
  type CreateCorrectionInput,
  type CreateCorrectionResult,
  type ExecutionReview,
  type ExecutionReviewSubmitFinding,
  type ExecutionReviewSubmitInput,
  type ExecutionReviewSubmitResult,
  type FindingRemediation,
  type FindingRemediationOutcome,
  type ReportWorkClassification,
  type ReviewFinding,
  type UpdateFindingInput,
} from '@876/projects/reviews'
import { hasSecret, secretFieldError } from './reviews.secrets.js'
import * as repository from './reviews.repository.js'

export type ReviewActor = {
  userId?: string | null
  executionId?: string | null
}

function findSecretField(body: ExecutionReviewSubmitInput): string | null {
  if (hasSecret(body.summary)) return 'summary'
  for (let i = 0; i < (body.findings?.length ?? 0); i++) {
    const finding = body.findings[i]
    if (hasSecret(finding.description)) return `findings[${i}].description`
    for (let j = 0; j < (finding.evidence?.length ?? 0); j++) {
      const ev = finding.evidence[j]
      if (ev.kind === 'note' && hasSecret(ev.text)) {
        return `findings[${i}].evidence[${j}].note`
      }
    }
  }
  return null
}

export function serializeExecutionReview(
  row: repository.ExecutionReviewRow
): ExecutionReview {
  return executionReviewSchema.parse({
    id: row.id,
    tenantId: row.tenantId,
    executionId: row.executionId,
    sourceReportId: row.sourceReportId ?? null,
    reviewerUserId: row.reviewerUserId ?? null,
    reviewerExecutionId: row.reviewerExecutionId ?? null,
    verdict: row.verdict,
    summaryMarkdown: row.summaryMarkdown,
    reviewedRevision: row.reviewedRevision ?? null,
    reviewedCriteria: Array.isArray(row.reviewedCriteria)
      ? row.reviewedCriteria
      : [],
    verificationIds: Array.isArray(row.verificationIds)
      ? row.verificationIds
      : [],
    briefContentHash: row.briefContentHash ?? null,
    provenance: row.provenance,
    sourceRef: row.sourceRef ?? null,
    createdAt: Number(row.createdAt),
  })
}

export function serializeFindingRemediation(
  row: repository.FindingRemediationRow
): FindingRemediation {
  return findingRemediationSchema.parse({
    id: row.id,
    tenantId: row.tenantId,
    findingId: row.findingId,
    correctionTaskId: row.correctionTaskId ?? null,
    executionId: row.executionId ?? null,
    verificationId: row.verificationId ?? null,
    outcome: row.outcome,
    noteMarkdown: row.noteMarkdown ?? null,
    createdAt: Number(row.createdAt),
  })
}

/** `F01` for the first finding of a review: position is zero-based. */
function findingLabel(position: number): string {
  return `F${String(position + 1).padStart(2, '0')}`
}

export function serializeReviewFinding(
  row: repository.ReviewFindingWithRemediationsRow
): ReviewFinding {
  const evidence = Array.isArray(row.evidence) ? row.evidence : []
  const criterion = (evidence as Array<Record<string, unknown>>).find(
    (e) => e && typeof e === 'object' && e.kind === 'criterion'
  )
  return reviewFindingSchema.parse({
    id: row.id,
    tenantId: row.tenantId,
    reviewId: row.reviewId,
    executionId: row.executionId,
    briefId: row.briefId ?? null,
    position: row.position,
    label: findingLabel(row.position),
    title: row.title,
    descriptionMarkdown: row.descriptionMarkdown,
    category: row.category,
    severity: row.severity,
    status: row.status,
    cause: row.cause,
    attribution: row.attribution,
    evidence,
    criterionId: row.criterionId ?? null,
    provenance: row.provenance,
    escaped: row.escaped,
    linkedIssueId: row.linkedIssueId ?? null,
    dismissReason: row.dismissReason ?? null,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
    ...(criterion?.text ? { requirement: criterion.text } : {}),
    remediations: (row.remediations ?? []).map(serializeFindingRemediation),
  })
}

export async function submitExecutionReview(
  organizationId: string,
  actor: ReviewActor,
  body: ExecutionReviewSubmitInput
): Promise<ServiceResult<ExecutionReviewSubmitResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id

  const execution = await retrieveExecutionForReview(tenantId, body.execution)
  if (!execution) {
    return { data: null, error: getError('projects/execution-not-found') }
  }

  if (actor.executionId && actor.executionId === body.execution) {
    return { data: null, error: getError('projects/review-self-review') }
  }

  if (body.verdict === 'accepted') {
    const hasBlocking = (body.findings ?? []).some(
      (f) => f.severity === 'critical' || f.severity === 'major'
    )
    if (hasBlocking) {
      return {
        data: null,
        error: getError('projects/review-open-blocking-findings'),
      }
    }
  }

  const secretField = findSecretField(body)
  if (secretField) return { data: null, error: secretFieldError(secretField) }

  if (body.sourceRef) {
    const existing = await repository.retrieveReviewBySourceRef(
      tenantId,
      body.sourceRef
    )
    if (existing) {
      return {
        data: {
          review: serializeExecutionReview(existing.review),
          findings: existing.findings.map(serializeReviewFinding),
        },
        error: null,
      }
    }
  }

  return {
    data: await persistReview(tenantId, execution, actor, body, 'manual'),
    error: null,
  }
}

async function persistReview(
  tenantId: string,
  execution: NonNullable<
    Awaited<ReturnType<typeof retrieveExecutionForReview>>
  >,
  actor: ReviewActor,
  body: ExecutionReviewSubmitInput,
  provenance: 'manual' | 'imported',
  /** Imported findings: their recorded states are written with the review. */
  recorded: RecordedFindingState[] = []
): Promise<ExecutionReviewSubmitResult> {
  let briefContentHash: string | null = null
  if (execution.briefId) {
    const brief = await retrieveBriefForReview(tenantId, execution.briefId)
    if (brief && typeof brief.bodyMarkdown === 'string') {
      briefContentHash = createHash('sha256')
        .update(brief.bodyMarkdown)
        .digest('hex')
    }
  }

  const nowSec = toDbUnixSeconds(nowUnixSeconds())
  const reviewId = generateId('executionReview')

  const findingsData: repository.ReviewFindingRow[] = []
  const remediationsData: repository.FindingRemediationRow[] = []
  for (let i = 0; i < (body.findings ?? []).length; i++) {
    const f = body.findings[i]
    const evidenceList: unknown[] = [...(f.evidence ?? [])]
    if (f.requirement) {
      evidenceList.push({ kind: 'criterion', text: f.requirement })
    }

    const state = recorded[i]
    const findingId = generateId('reviewFinding')
    if (state && state.status !== 'open') {
      const base = {
        id: generateId('findingRemediation'),
        tenantId,
        findingId,
        correctionTaskId: null,
        executionId: state.executionId,
        verificationId: null,
        noteMarkdown: null,
        createdAt: nowSec,
      }
      remediationsData.push({ ...base, outcome: 'addressed' })
      if (state.status === 'verified') {
        remediationsData.push({
          ...base,
          id: generateId('findingRemediation'),
          outcome: 'verified',
          noteMarkdown: 'imported from report',
        })
      }
    }
    findingsData.push({
      id: findingId,
      tenantId,
      reviewId,
      executionId: execution.id,
      briefId: execution.briefId ?? null,
      position: i,
      title: f.title,
      descriptionMarkdown: f.description ?? '',
      category: f.category,
      severity: f.severity,
      status: state?.status ?? 'open',
      cause: f.cause ?? 'unknown',
      attribution: f.attribution ?? 'unknown',
      evidence: evidenceList,
      criterionId: null,
      provenance,
      escaped: false,
      machineKey: null,
      updatedByUserId: null,
      updatedByExecutionId: null,
      linkedIssueId: null,
      dismissReason: null,
      createdAt: nowSec,
      updatedAt: nowSec,
    })
  }

  const reviewData: repository.ExecutionReviewRow = {
    id: reviewId,
    tenantId,
    executionId: execution.id,
    sourceReportId: null,
    reviewerUserId: actor.userId ?? null,
    reviewerExecutionId: actor.executionId ?? null,
    verdict: body.verdict,
    summaryMarkdown: body.summary ?? '',
    reviewedRevision: body.reviewedRevision ?? null,
    reviewedCriteria: body.criteria ?? [],
    verificationIds: body.verificationIds ?? [],
    briefContentHash,
    provenance,
    escaped: false,
    sourceRef: body.sourceRef ?? null,
    createdAt: nowSec,
  }

  let created: Awaited<ReturnType<typeof repository.createReviewWithFindings>>
  try {
    created = await repository.createReviewWithFindings(
      reviewData,
      findingsData,
      remediationsData
    )
  } catch (error) {
    // A concurrent submit with the same sourceRef won the unique index:
    // return that review, as the sequential path does.
    const winner = body.sourceRef
      ? await repository.retrieveReviewBySourceRef(tenantId, body.sourceRef)
      : null
    if (!winner) throw error
    created = winner
  }

  return {
    review: serializeExecutionReview(created.review),
    findings: created.findings.map((finding) =>
      serializeReviewFinding({
        ...finding,
        remediations: remediationsData.filter(
          (remediation) => remediation.findingId === finding.id
        ),
      })
    ),
  }
}

/** A finding state read from a report, written in the same transaction as the review. */
type RecordedFindingState = {
  status: 'open' | 'addressed' | 'verified'
  executionId: string
}

export type ImportedReviewFinding = ExecutionReviewSubmitFinding & {
  /** The state the report records for the finding. */
  status: 'open' | 'addressed' | 'verified'
  /** The Execution that fixed it, when the report names one. */
  remediationExecutionId?: string | null
}

export type ImportExecutionReviewInput = {
  execution: string
  sourceRef: string
  verdict: ExecutionReviewSubmitInput['verdict']
  summary: string
  findings: ImportedReviewFinding[]
}

export type ImportExecutionReviewResult = {
  action: 'created' | 'unchanged' | 'conflict'
  review: ExecutionReview
  findings: ReviewFinding[]
  problems: string[]
}

/** The verdict an imported review is stored with, and why it may differ. */
function importedVerdict(input: ImportExecutionReviewInput) {
  const problems: string[] = []
  let verdict = input.verdict
  if (
    verdict === 'accepted' &&
    input.findings.some(
      (f) =>
        f.status === 'open' &&
        (f.severity === 'critical' || f.severity === 'major')
    )
  ) {
    verdict = 'changes_requested'
    problems.push(
      'The report says accepted but a critical or major finding is still open; imported as changes_requested.'
    )
  }
  return { verdict, problems }
}

function isSameReview(
  existing: NonNullable<
    Awaited<ReturnType<typeof repository.retrieveReviewBySourceRef>>
  >,
  input: ImportExecutionReviewInput,
  verdict: ImportExecutionReviewInput['verdict']
): boolean {
  return (
    existing.review.verdict === verdict &&
    existing.review.summaryMarkdown === input.summary &&
    existing.findings.length === input.findings.length &&
    existing.findings.every(
      (f, i) =>
        f.title === input.findings[i].title &&
        f.severity === input.findings[i].severity &&
        f.descriptionMarkdown === (input.findings[i].description ?? '')
    )
  )
}

/** What importing this review would do, without writing it. */
export async function compareImportedReview(
  organizationId: string,
  input: ImportExecutionReviewInput
): Promise<ServiceResult<ImportExecutionReviewResult['action']>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const existing = await repository.retrieveReviewBySourceRef(
    tenant.data.id,
    input.sourceRef
  )
  if (!existing) return { data: 'created', error: null }
  return {
    data: isSameReview(existing, input, importedVerdict(input).verdict)
      ? 'unchanged'
      : 'conflict',
    error: null,
  }
}

/**
 * Writes a review read from a repository file. Reviews are append-only: the
 * same sourceRef with the same content is unchanged, with different content a
 * conflict. An import never records `accepted` while a critical or major
 * finding is still open.
 */
export async function importExecutionReview(
  organizationId: string,
  input: ImportExecutionReviewInput
): Promise<ServiceResult<ImportExecutionReviewResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id

  const execution = await retrieveExecutionForReview(tenantId, input.execution)
  if (!execution) {
    return { data: null, error: getError('projects/execution-not-found') }
  }

  const { verdict, problems } = importedVerdict(input)

  const existing = await repository.retrieveReviewBySourceRef(
    tenantId,
    input.sourceRef
  )
  if (existing) {
    const same = isSameReview(existing, input, verdict)
    return {
      data: {
        action: same ? 'unchanged' : 'conflict',
        review: serializeExecutionReview(existing.review),
        findings: existing.findings.map(serializeReviewFinding),
        problems: same ? [] : problems,
      },
      error: null,
    }
  }

  const body: ExecutionReviewSubmitInput = {
    execution: input.execution,
    verdict,
    summary: input.summary,
    sourceRef: input.sourceRef,
    criteria: [],
    verificationIds: [],
    findings: input.findings.map((f) => ({
      title: f.title,
      description: f.description,
      category: f.category,
      severity: f.severity,
      cause: f.cause,
      attribution: f.attribution,
      evidence: f.evidence,
      requirement: f.requirement,
    })),
  }
  const secretField = findSecretField(body)
  if (secretField) return { data: null, error: secretFieldError(secretField) }

  const recorded: RecordedFindingState[] = []
  for (const wanted of input.findings) {
    let executionId = execution.id
    if (wanted.status !== 'open' && wanted.remediationExecutionId) {
      const remediator = await retrieveExecutionForReview(
        tenantId,
        wanted.remediationExecutionId
      )
      if (remediator) executionId = remediator.id
      else
        problems.push(
          `Finding "${wanted.title}" names the fixing Execution ${wanted.remediationExecutionId}, which does not exist; recorded against the reviewed Execution.`
        )
    }
    recorded.push({ status: wanted.status, executionId })
  }

  const created = await persistReview(
    tenantId,
    execution,
    {},
    body,
    'imported',
    recorded
  )
  return {
    data: {
      action: 'created',
      review: created.review,
      findings: created.findings,
      problems,
    },
    error: null,
  }
}

export async function listReviews(
  organizationId: string,
  executionId: string
): Promise<ServiceResult<ExecutionReview[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id

  const rows = await repository.listReviewsForExecution(tenantId, executionId)
  return {
    data: rows.map(serializeExecutionReview),
    error: null,
  }
}

export async function retrieveFinding(
  organizationId: string,
  id: string
): Promise<ServiceResult<ReviewFinding>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id

  const row = await repository.retrieveFinding(tenantId, id)
  if (!row) {
    return { data: null, error: getError('projects/finding-not-found') }
  }
  return {
    data: serializeReviewFinding(row),
    error: null,
  }
}

export async function listFindings(
  organizationId: string,
  filters: {
    execution?: string
    brief?: string
    run?: string
    model?: string
    correction?: string
    status?: string
    severity?: string
    category?: string
  } = {},
  readableProjectIds?: string[]
): Promise<ServiceResult<ReviewFinding[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id

  // A Run or model names Executions, not findings: resolve them through
  // Delivery, then narrow to the one Execution filter when both are given.
  let executionIds: string[] | undefined
  if (filters.run || filters.model) {
    executionIds = await listExecutionIdsForFindings(tenantId, {
      runId: filters.run,
      model: filters.model,
    })
    if (filters.execution) {
      executionIds = executionIds.filter((id) => id === filters.execution)
    }
    if (executionIds.length === 0) return { data: [], error: null }
  }

  if (readableProjectIds !== undefined) {
    if (readableProjectIds.length === 0) return { data: [], error: null }
    const allowedExecs = await prisma.execution.findMany({
      where: {
        tenantId,
        run: { projectId: { in: readableProjectIds } },
        ...(executionIds
          ? { id: { in: executionIds } }
          : filters.execution
            ? { id: filters.execution }
            : {}),
      },
      select: { id: true },
    })
    executionIds = allowedExecs.map((e) => e.id)
    if (executionIds.length === 0) return { data: [], error: null }
  }

  const rows = await repository.listFindings(tenantId, {
    ...(executionIds ? { executionIds } : { executionId: filters.execution }),
    briefId: filters.brief,
    correctionTaskId: filters.correction,
    status: filters.status,
    severity: filters.severity,
    category: filters.category,
  })
  return {
    data: rows.map(serializeReviewFinding),
    error: null,
  }
}

/** The Issue an Execution works on: its Brief's Run, else its own assignment or Run. */
async function resolveIssueIdForExecution(
  tenantId: string,
  execution: {
    runId?: string | null
    briefId?: string | null
    assignedIssueId?: string | null
  },
  fallbackBriefId?: string | null
): Promise<string | null> {
  const briefId = execution.briefId ?? fallbackBriefId ?? null
  if (briefId) {
    const brief = await retrieveBriefForReview(tenantId, briefId)
    if (brief?.runId) {
      const run = await retrieveRunForReview(tenantId, brief.runId)
      if (run?.issueId) return run.issueId
    }
  }
  if (execution.assignedIssueId) return execution.assignedIssueId
  if (execution.runId) {
    const run = await retrieveRunForReview(tenantId, execution.runId)
    return run?.issueId ?? null
  }
  return null
}

export async function createCorrection(
  organizationId: string,
  actor: ReviewActor,
  body: CreateCorrectionInput
): Promise<ServiceResult<CreateCorrectionResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id

  if (!body.findingIds || body.findingIds.length === 0) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'At least one finding is required to create a Correction.',
      }),
    }
  }

  const findings: repository.ReviewFindingWithRemediationsRow[] = []
  for (const findingId of body.findingIds) {
    const finding = await repository.retrieveFinding(tenantId, findingId)
    if (!finding) {
      return { data: null, error: getError('projects/finding-not-found') }
    }
    if (finding.status !== 'open') {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description: `Finding ${finding.id} is not open.`,
        }),
      }
    }
    findings.push(finding)
  }

  let issueId = body.issueId ?? null
  if (!issueId) {
    const firstFinding = findings[0]
    if (firstFinding.linkedIssueId) {
      issueId = firstFinding.linkedIssueId
    } else {
      const execution = await retrieveExecutionForReview(
        tenantId,
        firstFinding.executionId
      )
      issueId = await resolveIssueIdForExecution(
        tenantId,
        execution ?? {},
        firstFinding.briefId
      )
    }
  }
  if (!issueId) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Could not resolve an Issue for this Correction.',
      }),
    }
  }

  const taskResult = await createTask(organizationId, issueId, {
    title: body.title,
    description: body.description ?? '',
    planId: body.planId ?? null,
    taskClass: 'correction',
    origin: 'projects',
    assignedExecutionId: body.assignedExecutionId ?? null,
    createdByUserId: actor.userId ?? null,
    createdByExecutionId: actor.executionId ?? null,
  })
  if (taskResult.error !== null) return taskResult

  const nowSec = toDbUnixSeconds(nowUnixSeconds())
  const remediationRows: repository.FindingRemediationRow[] = findings.map(
    (finding) => ({
      id: generateId('findingRemediation'),
      tenantId,
      findingId: finding.id,
      correctionTaskId: taskResult.data.id,
      executionId: body.assignedExecutionId ?? null,
      verificationId: null,
      outcome: 'attempted',
      noteMarkdown: null,
      createdAt: nowSec,
    })
  )

  // The task and its remediation rows are written by different modules; if
  // the rows fail, cancel the task so no orphan Correction is left behind.
  let createdRemediations: repository.FindingRemediationRow[]
  try {
    createdRemediations = await repository.createRemediations(remediationRows)
  } catch (error) {
    await deleteTask(organizationId, taskResult.data.id)
    throw error
  }

  return {
    data: {
      task: taskResult.data,
      remediations: createdRemediations.map(serializeFindingRemediation),
    },
    error: null,
  }
}

/** Names the first executionId, correctionTaskId or verificationId that is not in the tenant. */
async function findUnknownReference(
  organizationId: string,
  tenantId: string,
  body: UpdateFindingInput
): Promise<string | null> {
  if (body.executionId?.trim()) {
    const execution = await retrieveExecutionForReview(
      tenantId,
      body.executionId
    )
    if (!execution) return 'executionId'
  }
  if (body.correctionTaskId?.trim()) {
    const task = await retrieveTask(organizationId, body.correctionTaskId)
    if (task.error !== null || task.data.taskClass !== 'correction')
      return 'correctionTaskId'
  }
  if (body.verificationId?.trim()) {
    const verification = await retrieveVerificationForReview(
      tenantId,
      body.verificationId
    )
    if (!verification) return 'verificationId'
  }
  return null
}

export async function updateFinding(
  organizationId: string,
  actor: ReviewActor,
  findingId: string,
  body: UpdateFindingInput
): Promise<ServiceResult<ReviewFinding>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id

  const finding = await repository.retrieveFinding(tenantId, findingId)
  if (!finding) {
    return { data: null, error: getError('projects/finding-not-found') }
  }

  const unknownReference = await findUnknownReference(
    organizationId,
    tenantId,
    body
  )
  if (unknownReference) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: `${unknownReference} does not exist in this organization.`,
      }),
    }
  }

  const from = finding.status
  const to = body.status
  let outcome: FindingRemediationOutcome
  let dismissReason: string | null | undefined = undefined

  if (from === 'open' && to === 'addressed') {
    const hasExecution = Boolean(body.executionId?.trim())
    const hasCorrection = Boolean(body.correctionTaskId?.trim())
    if (!hasExecution && !hasCorrection) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description:
            'Addressing a finding requires an executionId or correctionTaskId.',
        }),
      }
    }
    outcome = 'addressed'
  } else if (from === 'addressed' && to === 'verified') {
    const hasVerification = Boolean(body.verificationId?.trim())
    const hasNote = Boolean(body.note?.trim())
    if (!hasVerification && !hasNote) {
      return {
        data: null,
        error: getError('projects/finding-verification-required'),
      }
    }
    outcome = 'verified'
  } else if (from === 'addressed' && to === 'open') {
    outcome = 'unsuccessful'
    dismissReason = null
  } else if ((from === 'open' || from === 'addressed') && to === 'dismissed') {
    const hasNote = Boolean(body.note?.trim())
    const hasReason = Boolean(body.dismissReason)
    if (!hasNote || !hasReason) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description:
            'Dismissing a finding requires a non-empty note and a dismissReason.',
        }),
      }
    }
    outcome = 'not_applicable'
    dismissReason = body.dismissReason ?? null
  } else {
    return {
      data: null,
      error: getError('projects/finding-invalid-transition', {
        params: { from, to },
      }),
    }
  }

  const nowSec = toDbUnixSeconds(nowUnixSeconds())
  const remediationRow: repository.FindingRemediationRow = {
    id: generateId('findingRemediation'),
    tenantId,
    findingId: finding.id,
    correctionTaskId: body.correctionTaskId ?? null,
    executionId: body.executionId ?? null,
    verificationId: body.verificationId ?? null,
    outcome,
    noteMarkdown: body.note ?? null,
    createdAt: nowSec,
  }

  const updated = await repository.updateFindingWithRemediation(
    tenantId,
    finding.id,
    {
      status: to,
      ...(dismissReason !== undefined ? { dismissReason } : {}),
      updatedAt: nowSec,
      updatedByUserId: actor.userId ?? null,
      updatedByExecutionId: actor.executionId ?? null,
    },
    remediationRow
  )

  return {
    data: serializeReviewFinding(updated),
    error: null,
  }
}

export async function bindExecutionToCorrection(
  organizationId: string,
  _actor: ReviewActor,
  body: BindExecutionToCorrectionInput
): Promise<ServiceResult<BindExecutionToCorrectionResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id

  const execution = await retrieveExecutionForReview(tenantId, body.executionId)
  if (!execution) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Execution not found.',
      }),
    }
  }

  const taskResult = await retrieveTask(organizationId, body.correctionTaskId)
  if (
    taskResult.error !== null ||
    !taskResult.data ||
    taskResult.data.taskClass !== 'correction'
  ) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'Correction task not found or does not have taskClass correction.',
      }),
    }
  }

  const executionIssueId = await resolveIssueIdForExecution(tenantId, execution)

  if (!executionIssueId || taskResult.data.issueId !== executionIssueId) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          "The correction task's Issue must match the Execution's Issue.",
      }),
    }
  }

  const correctionFindings = await repository.listFindingsForCorrection(
    tenantId,
    body.correctionTaskId
  )

  if (execution.taskId && execution.taskId !== body.correctionTaskId) {
    const bound = await retrieveTask(organizationId, execution.taskId)
    if (bound.error === null && bound.data.taskClass === 'correction') {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description: 'The Execution is already bound to another Correction.',
        }),
      }
    }
  }

  if (execution.taskId === body.correctionTaskId) {
    const existingRemediations = correctionFindings
      .flatMap((f) => f.remediations ?? [])
      .filter(
        (r) =>
          r.correctionTaskId === body.correctionTaskId &&
          r.executionId === body.executionId
      )
    return {
      data: {
        executionId: body.executionId,
        correctionTaskId: body.correctionTaskId,
        remediations: existingRemediations.map(serializeFindingRemediation),
      },
      error: null,
    }
  }

  const nowSec = toDbUnixSeconds(nowUnixSeconds())
  const activeFindings = correctionFindings.filter(
    (f) => f.status === 'open' || f.status === 'addressed'
  )
  const remediationRows: repository.FindingRemediationRow[] =
    activeFindings.map((finding) => ({
      id: generateId('findingRemediation'),
      tenantId,
      findingId: finding.id,
      correctionTaskId: body.correctionTaskId,
      executionId: body.executionId,
      verificationId: null,
      outcome: 'attempted',
      noteMarkdown: null,
      createdAt: nowSec,
    }))

  const bound = await repository.bindExecutionToCorrectionTask({
    tenantId,
    executionId: body.executionId,
    runId: execution.runId,
    correctionTaskId: body.correctionTaskId,
    nowSec,
    remediations: remediationRows,
  })

  return {
    data: {
      executionId: body.executionId,
      correctionTaskId: body.correctionTaskId,
      remediations: bound.remediations.map(serializeFindingRemediation),
    },
    error: null,
  }
}

export async function classifyReport(
  organizationId: string,
  reportId: string
): Promise<ServiceResult<ReportWorkClassification>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id

  const row = await repository.retrieveReportForClassification(
    tenantId,
    reportId
  )
  if (!row) {
    return {
      data: null,
      error: getError('projects/execution-report-not-found'),
    }
  }

  let isCorrectionTask = false
  if (row.execution.taskId) {
    if (row.execution.task) {
      isCorrectionTask = row.execution.task.taskClass === 'correction'
    } else {
      const taskResult = await retrieveTask(
        organizationId,
        row.execution.taskId
      )
      isCorrectionTask =
        taskResult.error === null && taskResult.data.taskClass === 'correction'
    }
  }

  const correctionTaskId = isCorrectionTask ? row.execution.taskId : null
  const work = isCorrectionTask
    ? 'corrective'
    : row.execution.role === 'reviewer'
      ? 'review'
      : 'implementation'

  let findingIds: string[] = []
  let sourceExecutionIds: string[] = []
  if (correctionTaskId) {
    const findings = await repository.listFindingsForCorrection(
      tenantId,
      correctionTaskId
    )
    findingIds = findings.map((f) => f.id)
    sourceExecutionIds = Array.from(new Set(findings.map((f) => f.executionId)))
  }

  return {
    data: reportWorkClassificationSchema.parse({
      work,
      executionId: row.executionId,
      role: row.execution.role,
      model: {
        modelKey:
          row.execution.modelKey ?? row.execution.rawModelIdentifier ?? null,
        harnessKey: row.execution.harnessKey ?? null,
        reasoningEffort:
          row.execution.reasoningEffort ??
          row.execution.rawReasoningEffort ??
          null,
      },
      correctionTaskId,
      findingIds,
      sourceExecutionIds,
      briefId: row.execution.briefId ?? null,
    }),
    error: null,
  }
}

/** Findings a Correction addresses, for the Brief context of its worker. */
export async function listCorrectionFindings(
  tenantId: string,
  correctionTaskId: string
): Promise<repository.ReviewFindingWithRemediationsRow[]> {
  return repository.listFindingsForCorrection(tenantId, correctionTaskId)
}

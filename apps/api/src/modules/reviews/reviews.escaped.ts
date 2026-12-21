import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  resolveEnabledTenant,
  retrieveQualityExecution,
} from '../delivery/index.js'
import type { ServiceResult } from '../delivery/index.js'
import {
  retrieve as retrieveIssue,
  update as updateIssue,
} from '../issues/index.js'
import type {
  EscapedDefectRecordInput,
  ExecutionReviewSubmitResult,
} from '@876/projects/reviews'
import * as repository from './reviews.repository.js'
import { hasSecret, secretFieldError } from './reviews.secrets.js'
import {
  serializeExecutionReview,
  serializeReviewFinding,
  type ReviewActor,
} from './reviews.service.js'

/** Source prefix that makes the escaped-defect review idempotent. */
const ESCAPED_SOURCE_PREFIX = 'escaped:'

const MISSING_EXECUTION_REASON =
  'Name the Execution that introduced the defect; if you do not know it, say so in the Issue instead.'

/**
 * Links a defect found after acceptance to the Execution that introduced it:
 * one idempotent review holding one escaped finding. Without an Execution
 * there is nothing to attach to, so nothing is written.
 */
export async function recordEscapedDefect(
  organizationId: string,
  actor: ReviewActor,
  input: EscapedDefectRecordInput
): Promise<ServiceResult<ExecutionReviewSubmitResult>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id

  if (hasSecret(input.title)) {
    return { data: null, error: secretFieldError('title') }
  }
  if (hasSecret(input.description)) {
    return { data: null, error: secretFieldError('description') }
  }

  const issue = await retrieveIssue(organizationId, input.issueId)
  if (issue.error !== null) return { data: null, error: issue.error }

  if (!input.executionId) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: `The request could not be processed: ${MISSING_EXECUTION_REASON}`,
        reason: MISSING_EXECUTION_REASON,
        description: MISSING_EXECUTION_REASON,
      }),
    }
  }

  const execution = await retrieveQualityExecution(tenantId, input.executionId)
  if (!execution) {
    return { data: null, error: getError('projects/execution-not-found') }
  }
  if (execution.projectId !== issue.data.projectId) {
    const reason =
      'The Execution belongs to a different project than the Issue.'
    return {
      data: null,
      error: getError('projects/invalid-request', {
        message: `The request could not be processed: ${reason}`,
        reason,
        description: reason,
      }),
    }
  }

  if (input.introducedInReleaseId !== undefined) {
    const actorRef = actor.userId
      ? { type: 'user' as const, id: actor.userId }
      : actor.executionId
        ? { type: 'agent' as const, id: actor.executionId }
        : { type: 'system' as const }
    const issueUpdate = await updateIssue(
      organizationId,
      issue.data.id,
      { introducedInReleaseId: input.introducedInReleaseId },
      { actor: actorRef }
    )
    if (issueUpdate.error !== null)
      return { data: null, error: issueUpdate.error }
  }

  const sourceRef = `${ESCAPED_SOURCE_PREFIX}${issue.data.id}:${execution.id}`
  const existing = await repository.retrieveReviewBySourceRef(
    tenantId,
    sourceRef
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

  const nowSec = toDbUnixSeconds(nowUnixSeconds())
  const reviewId = generateId('executionReview')
  const finding: repository.ReviewFindingRow = {
    id: generateId('reviewFinding'),
    tenantId,
    reviewId,
    executionId: execution.id,
    briefId: execution.briefId,
    position: 0,
    title: input.title,
    descriptionMarkdown: input.description,
    category: input.category ?? 'incorrect-implementation',
    severity: input.severity ?? 'major',
    status: 'open',
    cause: 'implementation',
    attribution: 'probable',
    evidence: [],
    criterionId: null,
    provenance: 'manual',
    escaped: true,
    machineKey: null,
    updatedByUserId: null,
    updatedByExecutionId: null,
    linkedIssueId: issue.data.id,
    dismissReason: null,
    createdAt: nowSec,
    updatedAt: nowSec,
  }
  const review: repository.ExecutionReviewRow = {
    id: reviewId,
    tenantId,
    executionId: execution.id,
    sourceReportId: null,
    reviewerUserId: actor.userId ?? null,
    reviewerExecutionId: actor.executionId ?? null,
    verdict: 'changes_requested',
    summaryMarkdown: 'Defect found after acceptance.',
    reviewedRevision: null,
    reviewedCriteria: [],
    verificationIds: [],
    briefContentHash: null,
    provenance: 'manual',
    escaped: true,
    sourceRef,
    createdAt: nowSec,
  }

  let created: Awaited<ReturnType<typeof repository.createReviewWithFindings>>
  try {
    created = await repository.createReviewWithFindings(review, [finding])
  } catch (error) {
    const winner = await repository.retrieveReviewBySourceRef(
      tenantId,
      sourceRef
    )
    if (!winner) throw error
    created = winner
  }
  return {
    data: {
      review: serializeExecutionReview(created.review),
      findings: created.findings.map(serializeReviewFinding),
    },
    error: null,
  }
}

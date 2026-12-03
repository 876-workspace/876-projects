import type { DefectClaimFinding } from '@876/projects'

import { generateId } from '../../platform/ids.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { createIssueInTransaction } from '../issues/index.js'
import {
  ClaimRefusedError,
  claimIssue,
  type ClaimRequest,
} from './issue-claim.service.js'

const NOT_RECORDED_LINE: Record<
  Exclude<DefectClaimFinding, 'owned_defect'>,
  string
> = {
  operational:
    'No Issue created: an operational failure is not a product defect. Record it in your Execution Report or as a blocker on your Run, and continue your work.',
  unverified:
    'No Issue created: the cause is not confirmed. Record the command, result and evidence in your Execution Report and continue your work. Claim again with finding owned_defect when evidence shows a defect in software the Project owns.',
}

export type DefectClaimRequest = Omit<
  ClaimRequest,
  'issueId' | 'projectId'
> & {
  projectId: string
  finding: DefectClaimFinding
  fingerprint: { hash: string; normalized: string }
  title: string
  evidence: string
  /** The Project's default state and type for a new Issue. */
  create: {
    state: { id: string; key: string }
    type: { id: string; key: string }
  }
}

export type DefectClaimResult =
  | {
      outcome: 'created' | 'claimed'
      issue: { id: string; identifier: string }
      claimId: string
    }
  | {
      outcome: 'not_recorded'
      issue: null
      claimId: null
      line: string
    }
  | {
      outcome: 'refused'
      issue: { id: string; identifier: string }
      error: ClaimRefusedError
    }

const EVIDENCE_LIMIT = 2000

/** `Also seen (df1:ab12…): …`, the one comment a losing caller leaves. */
export function evidenceMarker(fingerprint: string): string {
  return `Also seen (${fingerprint})`
}

async function appendEvidence(
  tx: Prisma.TransactionClient,
  request: DefectClaimRequest,
  issue: { id: string }
): Promise<void> {
  const marker = evidenceMarker(request.fingerprint.hash)
  // One comment per fingerprint and caller: a retry or a second failure adds nothing.
  const existing = await tx.comment.findFirst({
    where: {
      tenantId: request.tenantId,
      issueId: issue.id,
      actorType: 'agent',
      actorId: request.executionId,
      body: { startsWith: marker },
      deletedAt: null,
    },
    select: { id: true },
  })
  if (existing) return
  await tx.comment.create({
    data: {
      id: generateId('comment'),
      tenantId: request.tenantId,
      issueId: issue.id,
      actorType: 'agent',
      actorId: request.executionId,
      body: `${marker}: ${request.evidence.slice(0, EVIDENCE_LIMIT)}`,
      contentFormat: 'markdown',
      createdAt: request.timestamp,
      updatedAt: request.timestamp,
    },
  })
}

function claimRequest(
  request: DefectClaimRequest,
  issueId: string
): ClaimRequest {
  const { finding, fingerprint, title, evidence, create, ...claim } = request
  void finding
  void fingerprint
  void title
  void evidence
  void create
  return { ...claim, issueId }
}

/**
 * Claim-or-create for a live defect, in the caller's transaction. Calls with
 * one fingerprint are serialized by an advisory lock (and backed by the
 * partial unique index on open fingerprints), so ten parallel calls create
 * exactly one Issue and one claim and nine get `ISSUE_CLAIMED`. A refused
 * caller's evidence is kept as one comment, so the result is returned rather
 * than thrown: the comment must commit.
 */
export async function claimOrCreateDefect(
  tx: Prisma.TransactionClient,
  request: DefectClaimRequest
): Promise<DefectClaimResult> {
  const key = `defect-fingerprint:${request.tenantId}:${request.projectId}:${request.fingerprint.hash}`
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`

  let open = await tx.issueFingerprint.findFirst({
    where: {
      tenantId: request.tenantId,
      projectId: request.projectId,
      fingerprint: request.fingerprint.hash,
      closedAt: null,
    },
    include: {
      issue: {
        select: {
          id: true,
          identifier: true,
          completedAt: true,
          canceledAt: true,
          deletedAt: true,
          archivedAt: true,
        },
      },
    },
  })
  // Closing an Issue frees its fingerprint for a recurrence.
  if (
    open &&
    (open.issue.completedAt !== null ||
      open.issue.canceledAt !== null ||
      open.issue.deletedAt !== null ||
      open.issue.archivedAt !== null)
  ) {
    await tx.issueFingerprint.update({
      where: { id: open.id },
      data: { closedAt: request.timestamp },
    })
    open = null
  }

  if (open) {
    const issue = { id: open.issue.id, identifier: open.issue.identifier }
    try {
      const claimed = await claimIssue(tx, claimRequest(request, issue.id))
      return { outcome: 'claimed', issue, claimId: claimed.claimId }
    } catch (error) {
      if (!(error instanceof ClaimRefusedError)) throw error
      if (error.code === 'ISSUE_CLAIMED') await appendEvidence(tx, request, issue)
      return { outcome: 'refused', issue, error }
    }
  }

  if (request.finding !== 'owned_defect') {
    return {
      outcome: 'not_recorded',
      issue: null,
      claimId: null,
      line: NOT_RECORDED_LINE[request.finding],
    }
  }

  const issue = await createIssueInTransaction(
    tx as never,
    {
      id: generateId('issue'),
      tenantId: request.tenantId,
      projectId: request.projectId,
      title: request.title,
      description: request.evidence.slice(0, EVIDENCE_LIMIT),
      goalId: null,
      status: request.create.state.key,
      workflowStateId: request.create.state.id,
      typeKey: request.create.type.key,
      workItemTypeId: request.create.type.id,
      priority: 'none',
      position: 0,
      createdAt: request.timestamp,
      updatedAt: request.timestamp,
    },
    { type: 'agent', id: request.executionId }
  )
  await tx.issueFingerprint.create({
    data: {
      id: generateId('issueFingerprint'),
      tenantId: request.tenantId,
      projectId: request.projectId,
      issueId: issue.id,
      fingerprint: request.fingerprint.hash,
      normalized: request.fingerprint.normalized,
      createdAt: request.timestamp,
    },
  })
  const claimed = await claimIssue(tx, claimRequest(request, issue.id))
  return {
    outcome: 'created',
    issue: { id: issue.id, identifier: issue.identifier },
    claimId: claimed.claimId,
  }
}

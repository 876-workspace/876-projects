import {
  isExternalProvenance,
  isRuntimeOnlyProvenance,
} from '@876/projects/runtime/trust'
import { prisma } from '../../db/index.js'
import type { VerificationState } from './code.readiness.js'

/**
 * 876 verification for an Issue, derived from its acceptance criteria and the
 * Verification rows on its Runs. GitHub approvals and check results are never
 * inputs (R6), and runtime-only telemetry cannot satisfy it.
 */
export function deriveVerification(input: {
  required: boolean
  criteria: readonly string[]
  verifications: readonly { status: string; provenance: string | null }[]
}): VerificationState {
  if (!input.required) return 'not_required'
  const proofs = input.verifications.filter(
    (v) =>
      !isRuntimeOnlyProvenance(v.provenance) &&
      !isExternalProvenance(v.provenance)
  )
  if (
    input.criteria.includes('failed') ||
    proofs.some((v) => v.status === 'failed')
  )
    return 'failed'
  if (input.criteria.length > 0) {
    const open = input.criteria.some((s) => s === 'pending')
    return open ? 'pending' : 'passed'
  }
  return proofs.length > 0 && proofs.every((v) => v.status === 'passed')
    ? 'passed'
    : 'pending'
}

/** Combines several Issues linked to one PR: every Issue must pass. */
export function combineVerification(
  states: readonly VerificationState[]
): VerificationState {
  if (states.includes('failed')) return 'failed'
  if (states.includes('pending')) return 'pending'
  return states.includes('passed') ? 'passed' : 'not_required'
}

/** Three bounded queries for any number of Issues; no per-Issue reads. */
export async function loadVerificationStates(
  tenantId: string,
  issueIds: string[]
): Promise<Map<string, VerificationState>> {
  const result = new Map<string, VerificationState>()
  if (issueIds.length === 0) return result
  const [issues, criteria, verifications] = await Promise.all([
    prisma.issue.findMany({
      where: { tenantId, id: { in: issueIds } },
      select: { id: true, projectId: true },
      take: 200,
    }),
    prisma.issueAcceptanceCriterion.findMany({
      where: { tenantId, issueId: { in: issueIds } },
      select: { issueId: true, status: true },
      take: 2000,
    }),
    prisma.verification.findMany({
      where: { tenantId, run: { issueId: { in: issueIds } } },
      select: {
        status: true,
        evidenceProvenance: true,
        run: { select: { issueId: true } },
      },
      take: 2000,
    }),
  ])
  const projectIds = [
    ...new Set(issues.flatMap((i) => (i.projectId ? [i.projectId] : []))),
  ]
  const configs = await prisma.gitHubProjectConfig.findMany({
    where: { tenantId, projectId: { in: projectIds } },
    select: { projectId: true, requireVerificationForMerge: true },
  })
  const required = new Map(
    configs.map((c) => [c.projectId, c.requireVerificationForMerge])
  )
  for (const issue of issues)
    result.set(
      issue.id,
      deriveVerification({
        required: issue.projectId
          ? (required.get(issue.projectId) ?? false)
          : false,
        criteria: criteria
          .filter((c) => c.issueId === issue.id)
          .map((c) => c.status),
        verifications: verifications
          .filter((v) => v.run?.issueId === issue.id)
          .map((v) => ({
            status: v.status,
            provenance: v.evidenceProvenance,
          })),
      })
    )
  return result
}

/** Issues linked to pull requests, for the merge gate (any Issue that needs verification). */
export async function listLinkedIssueIds(
  tenantId: string,
  codePullRequestId: string
) {
  const links = await prisma.workItemDevelopmentLink.findMany({
    where: { tenantId, codePullRequestId },
    select: { workItemId: true },
    take: 50,
  })
  return [...new Set(links.map((l) => l.workItemId))]
}

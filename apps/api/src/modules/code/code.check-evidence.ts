import { createHash } from 'node:crypto'
import { EXTERNAL_EVIDENCE_PROVENANCE } from '@876/projects/runtime/trust'
import { prisma } from '../../db/index.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'

type EvidencePullRequest = {
  id: string
  tenantId: string
  url: string
  checksState: string
  checksHeadSha: string | null
  checksTotal: number
  checksFailed: number
}

/** One row per Run and head SHA, whatever the delivery, so replays never duplicate. */
export const checkEvidenceId = (runId: string, headSha: string) =>
  `verification_gh_${createHash('sha256').update(`${runId}:${headSha}`).digest('hex').slice(0, 32)}`

/**
 * Records the GitHub check rollup as `external` evidence on every Run linked
 * to the pull request. Pending and unknown rollups record nothing. It is
 * displayed as GitHub evidence and is never an input to the verification gate.
 */
export async function recordCheckEvidence(pr: EvidencePullRequest) {
  const sha = pr.checksHeadSha
  if (!sha || !['PASSING', 'FAILING'].includes(pr.checksState)) return 0
  const links = await prisma.workItemDevelopmentLink.findMany({
    where: {
      tenantId: pr.tenantId,
      codePullRequestId: pr.id,
      runId: { not: null },
    },
    select: { runId: true },
    take: 50,
  })
  const runIds = [...new Set(links.flatMap((l) => (l.runId ? [l.runId] : [])))]
  const at = BigInt(nowUnixSeconds())
  const passed = pr.checksState === 'PASSING'
  const summary = passed
    ? `${pr.checksTotal} GitHub checks passed on ${sha.slice(0, 7)}`
    : `${pr.checksFailed} of ${pr.checksTotal} GitHub checks failed on ${sha.slice(0, 7)}`
  for (const runId of runIds) {
    const data = {
      status: passed ? 'passed' : 'failed',
      summary,
      testCount: pr.checksTotal,
      failureCount: pr.checksFailed,
      externalUrl: pr.url,
      verifiedAt: at,
      updatedAt: at,
    }
    await prisma.verification.upsert({
      where: { id: checkEvidenceId(runId, sha) },
      create: {
        id: checkEvidenceId(runId, sha),
        tenantId: pr.tenantId,
        runId,
        name: 'GitHub checks',
        kind: 'github-checks',
        level: 'external',
        evidenceProvenance: EXTERNAL_EVIDENCE_PROVENANCE,
        createdAt: at,
        ...data,
      },
      update: data,
    })
  }
  return runIds.length
}

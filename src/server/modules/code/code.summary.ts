import {
  computeMergeReadiness,
  type MergeReadiness,
  type VerificationState,
} from './code.readiness.js'
import type { PullRequestDetail } from './code.repository.js'
import { serializeCodePullRequest } from './code.serializers.js'

/** Open pull requests are re-read when GitHub has not reported mergeability or data is old. */
export const STALE_AFTER_SECONDS = 120

export function isPullRequestStale(
  row: Pick<PullRequestDetail, 'state' | 'mergeableState' | 'lastSyncedAt'>,
  now = Math.floor(Date.now() / 1000)
) {
  if (row.state !== 'open') return false
  if (!row.mergeableState || row.mergeableState === 'unknown') return true
  return (
    row.lastSyncedAt === null ||
    now - Number(row.lastSyncedAt) > STALE_AFTER_SECONDS
  )
}

export function readinessOf(
  pr: ReturnType<typeof serializeCodePullRequest>,
  verification: VerificationState
): MergeReadiness {
  return computeMergeReadiness({
    state: pr.state,
    draft: pr.draft,
    headSha: pr.headSha,
    mergeableState: pr.mergeableState,
    reviewState: pr.reviewState,
    reviewers: pr.reviewers,
    checksState: pr.checksState,
    checks: pr.checks,
    verification: { state: verification },
  })
}

/** The Issue-facing read model. Readiness is always computed here, never supplied. */
export function summarizePullRequest(
  row: PullRequestDetail,
  verification: VerificationState,
  now = Math.floor(Date.now() / 1000),
  mergeEnabled = false
) {
  const pr = serializeCodePullRequest(row, now)
  const readiness = readinessOf(pr, verification)
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\//.exec(pr.url)
  return {
    ...pr,
    provider: 'github' as const,
    repository: {
      id: pr.repositoryId,
      owner: match?.[1] ?? null,
      name: match?.[2] ?? null,
    },
    verification: { state: verification },
    readiness,
    /** Whether the Merge action is offered. The server re-checks everything on merge. */
    merge: {
      enabled: mergeEnabled,
      available:
        mergeEnabled && pr.state === 'open' && readiness.state === 'ready',
    },
    stale: isPullRequestStale(row, now),
    syncedAt: pr.lastSyncedAt,
  }
}
export type PullRequestSummary = ReturnType<typeof summarizePullRequest>

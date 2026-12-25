import {
  getError,
  isProjectsError,
  type ProjectsError,
} from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { GitHubProviderError } from '../../providers/github/github-issues.js'
import { isConnectionActive } from '../../providers/github/connection-state.js'
import { createGitHubCodeProvider } from '../../providers/github/github-pull-requests.js'
import { listIssueCodePullRequestIds } from '../development-links/index.js'
import { referencesFromBody } from '../development-links/index.js'
import * as tenants from '../tenants/index.js'
import { isReviewState } from '../../providers/github/github-pull-requests.js'
import { syncRepositoryFacts } from './code.lifecycle.js'
import { recordPullRequest } from './code.pull-requests.js'
import { readBodyFacts } from './code.agent-marks.js'
import * as repository from './code.repository.js'
import {
  serializeCodePullRequest,
  serializeCodeRepository,
  type SerializedCodePullRequest,
} from './code.serializers.js'
import { countCodeMetric } from '../../platform/code-metrics.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { recordCheckEvidence } from './code.check-evidence.js'

async function guarded<T>(
  operation: () => Promise<T | ProjectsError>
): Promise<ServiceResult<T>> {
  try {
    const value = await operation()
    return isProjectsError(value)
      ? { data: null, error: value }
      : { data: value, error: null }
  } catch (error) {
    if (error instanceof GitHubProviderError) {
      if (error.code === 'projects/github-rate-limited')
        countCodeMetric('rate-limit.pressure', { code: error.code })
      return { data: null, error: getError(error.code) }
    }
    throw error
  }
}

/** Internal read for later slices: provider PR state for an Issue's linked pull requests. */
export async function listPullRequestsForIssue(
  tenantId: string,
  issueId: string
): Promise<SerializedCodePullRequest[]> {
  const ids = await listIssueCodePullRequestIds(tenantId, issueId)
  if (ids.length === 0) return []
  const rows = await repository.listPullRequestsByIds(tenantId, ids)
  return rows.map((row) => serializeCodePullRequest(row))
}

export function listRepositories(organizationId: string) {
  return guarded(async () => {
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return getError('projects/tenant-not-found')
    return (await repository.listConnections(tenant.id)).map(
      serializeCodeRepository
    )
  })
}

const SYNC_STAMPS = new Set(['lastSyncedAt', 'updatedAt', 'lastEventAt'])

/** Stored state with sync timestamps removed, so a no-op reconcile compares equal. */
function fingerprint(row: unknown) {
  return JSON.stringify(row ?? null, (key, value) =>
    SYNC_STAMPS.has(key)
      ? undefined
      : typeof value === 'bigint'
        ? value.toString()
        : value
  )
}

/** Stored pull request only. No provider call and no write; refresh is `reconcilePullRequest`. */
export function getStoredPullRequest(
  organizationId: string,
  repositoryId: string,
  number: number
) {
  return guarded(async () => {
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return getError('projects/tenant-not-found')
    const detail = await repository.getPullRequestDetail(
      tenant.id,
      repositoryId,
      number
    )
    if (!detail) return getError('projects/github-pull-request-not-found')
    return serializeCodePullRequest(detail)
  })
}

export function getProjectPullRequest(
  organizationId: string,
  projectId: string,
  pullRequestId: string
) {
  return guarded(async () => {
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return getError('projects/tenant-not-found')
    const project = await repository.getProject(tenant.id, projectId)
    if (!project) return getError('projects/project-not-found')
    const detail = await repository.getPullRequestDetailById(
      tenant.id,
      pullRequestId
    )
    if (!detail) return getError('projects/github-pull-request-not-found')
    const allowed = await repository.isPullRequestInProject(
      tenant.id,
      projectId,
      detail
    )
    if (!allowed) return getError('projects/github-pull-request-not-found')
    return serializeCodePullRequest(detail)
  })
}

/**
 * Fetches the current PR, its reviews and combined checks through the provider
 * and writes them through the same functions webhooks use. Safe to repeat.
 */
export function reconcilePullRequest(
  organizationId: string,
  repositoryId: string,
  number: number
) {
  return guarded(async () => {
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return getError('projects/tenant-not-found')
    const connection = await repository.getConnectionState(
      tenant.id,
      repositoryId
    )
    if (!connection) return getError('projects/github-repository-not-connected')
    if (!isConnectionActive(connection))
      return getError('projects/github-integration-removed')
    const before = await repository.getPullRequestDetail(
      tenant.id,
      repositoryId,
      number
    )
    const provider = await createGitHubCodeProvider(connection)
    const fullName = await syncRepositoryFacts(connection, provider.repository)
    const target = { ...connection, fullName }
    const remote = await provider.getPullRequest(number)
    // The body is read only to extract identifiers and marks, then dropped.
    const references = referencesFromBody(remote.bodyForMentionExtraction)
    const { row } = await recordPullRequest(
      target,
      {
        ...remote.snapshot,
        repositoryFullName: fullName,
        bodyFacts: readBodyFacts(remote.bodyForMentionExtraction),
      },
      {
        references,
        // Reconcile has no delivery; each reconcile is its own idempotency scope.
        deliveryId: `reconcile-${nowUnixSeconds()}-${number}`,
      }
    )
    const reviews = (await provider.listReviews(number))
      .filter(
        (review) =>
          review.account !== null &&
          isReviewState(review.state) &&
          review.submittedAt !== null
      )
      .sort((a, b) => (a.submittedAt ?? 0) - (b.submittedAt ?? 0))
    for (const review of reviews) {
      if (!review.account || !isReviewState(review.state)) continue
      await repository.applyReview(tenant.id, row.id, {
        login: review.account.login,
        githubUserId: review.account.githubUserId,
        bot: review.account.bot,
        state: review.state,
        reviewId: review.id,
        at: review.submittedAt ?? nowUnixSeconds(),
      })
    }
    const { checks, statuses } = await provider.listChecks(
      remote.snapshot.headSha
    )
    for (const check of [...checks, ...statuses])
      await repository.applyCheck(tenant.id, repositoryId, [number], {
        kind: check.kind,
        externalId: check.externalId,
        name: check.name,
        url: check.url,
        headSha: check.headSha,
        state: check.state,
        observedAt: check.observedAt ?? nowUnixSeconds(),
      })
    const detail = await repository.getPullRequestDetail(
      tenant.id,
      repositoryId,
      number
    )
    if (!detail) return getError('projects/github-pull-request-not-found')
    await recordCheckEvidence(detail)
    if (fingerprint(before) !== fingerprint(detail))
      countCodeMetric('reconcile.repaired', {
        tenantId: tenant.id,
        code: detail.state,
      })
    return serializeCodePullRequest(detail)
  })
}

/** Live from GitHub, names and counts only, never stored. */
export function listPullRequestFiles(
  organizationId: string,
  repositoryId: string,
  number: number
) {
  return guarded(async () => {
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return getError('projects/tenant-not-found')
    const connection = await repository.getConnectionState(
      tenant.id,
      repositoryId
    )
    if (!connection) return getError('projects/github-repository-not-connected')
    if (!isConnectionActive(connection))
      return getError('projects/github-integration-removed')
    const row = await repository.getPullRequestDetail(
      tenant.id,
      repositoryId,
      number
    )
    if (!row) return getError('projects/github-pull-request-not-found')
    const provider = await createGitHubCodeProvider(connection)
    const result = await provider.listChangedFiles(number, row.changedFiles)
    return {
      object: 'pull-request-files' as const,
      pullRequestNumber: number,
      files: result.files,
      truncated: result.truncated,
      limit: 300,
    }
  })
}

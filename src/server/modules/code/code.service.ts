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
import { extractIssueIdentifiers } from '../development-links/issue-identifiers.js'
import * as issues from '../issues/index.js'
import * as tenants from '../tenants/index.js'
import { isReviewState } from '../../providers/github/github-pull-requests.js'
import { syncRepositoryFacts } from './code.lifecycle.js'
import { recordPullRequest } from './code.pull-requests.js'
import * as repository from './code.repository.js'
import {
  serializeCodePullRequest,
  serializeCodeRepository,
  type SerializedCodePullRequest,
} from './code.serializers.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'

async function guarded<T>(
  operation: () => Promise<T | ProjectsError>
): Promise<ServiceResult<T>> {
  try {
    const value = await operation()
    return isProjectsError(value)
      ? { data: null, error: value }
      : { data: value, error: null }
  } catch (error) {
    if (error instanceof GitHubProviderError)
      return { data: null, error: getError(error.code) }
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

export function listIssuePullRequests(
  organizationId: string,
  issueRef: string
) {
  return guarded(async () => {
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return getError('projects/tenant-not-found')
    const issue = await issues.retrieve(organizationId, issueRef)
    if (issue.error) return issue.error
    return listPullRequestsForIssue(tenant.id, issue.data.id)
  })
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
    const provider = await createGitHubCodeProvider(connection)
    const fullName = await syncRepositoryFacts(connection, provider.repository)
    const target = { ...connection, fullName }
    const remote = await provider.getPullRequest(number)
    // The body is read only to extract identifiers, then dropped.
    const mentions = extractIssueIdentifiers(remote.bodyForMentionExtraction)
    const { row } = await recordPullRequest(
      target,
      { ...remote.snapshot, repositoryFullName: fullName },
      {
        mentions,
        trigger:
          remote.snapshot.state === 'merged'
            ? 'development.pull-request.merged'
            : remote.snapshot.state === 'open'
              ? 'development.pull-request.opened'
              : undefined,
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
    return serializeCodePullRequest(detail)
  })
}

import { nowUnixSeconds } from '../../platform/timestamps.js'
import {
  attachCodePullRequestToLinks,
  linkGitHubDevelopmentObject,
  SignedMergeRepositoryMismatchError,
  type GitHubDevelopmentObject,
} from '../development-links/index.js'
import type {
  PullRequestSnapshot,
  StoredCheck,
  StoredCommentEvent,
  StoredDeployment,
  StoredReviewEvent,
} from './code.events.js'
import { applyRepositoryName } from './code.lifecycle.js'
import * as repository from './code.repository.js'

export type PullRequestConnection = {
  tenantId: string
  repositoryId: string
  fullName: string
}

type LinkOptions = {
  /** Identifiers extracted from the PR body at receipt or reconcile; never the body. */
  mentions?: readonly string[]
  trigger?: GitHubDevelopmentObject['trigger']
  /** Review and check observations only ensure the row; they do not write links. */
  link?: boolean
}

/**
 * The single write path for pull request state: webhooks and reconcile both
 * call this. Older observations are skipped by the repository's ordering rule,
 * and links (written by development-links only) follow the stored state.
 */
export async function recordPullRequest(
  connection: PullRequestConnection,
  snapshot: PullRequestSnapshot,
  options: LinkOptions = {}
) {
  let fullName = connection.fullName
  if (!snapshot.url.startsWith(`https://github.com/${fullName}/pull/`)) {
    // A signed observation under a new name means a rename event was missed or
    // is still queued; adopt the name only when the URL proves it.
    const observed = snapshot.repositoryFullName
    if (
      !observed ||
      !snapshot.url.startsWith(`https://github.com/${observed}/pull/`)
    )
      throw new SignedMergeRepositoryMismatchError()
    fullName = await applyRepositoryName(connection, observed)
    if (fullName !== observed) throw new SignedMergeRepositoryMismatchError()
  }
  const { row, applied } = await repository.upsertPullRequest(
    connection.tenantId,
    connection.repositoryId,
    snapshot
  )
  const linkable = { ...connection, fullName }
  await attachCodePullRequestToLinks(linkable, row.url, row.id)
  if (applied && options.link !== false)
    await linkGitHubDevelopmentObject(linkable, {
      kind: 'pull-request',
      url: row.url,
      externalId: String(row.number),
      label: row.title ?? `PR #${row.number}`,
      state: row.state as 'open' | 'closed' | 'merged',
      branch: row.headBranch ?? undefined,
      title: row.title ?? undefined,
      mentions: options.mentions,
      draft: row.draft,
      codePullRequestId: row.id,
      trigger: options.trigger,
    })
  return { row, applied }
}

export async function recordReview(
  connection: PullRequestConnection,
  event: StoredReviewEvent
) {
  const pullRequest = event.codePullRequest
    ? (
        await recordPullRequest(connection, event.codePullRequest, {
          link: false,
        })
      ).row
    : await repository.findPullRequest(
        connection.tenantId,
        connection.repositoryId,
        event.pullRequestNumber
      )
  if (!pullRequest) return null
  return repository.applyReview(connection.tenantId, pullRequest.id, {
    login: event.review.login,
    githubUserId: event.review.githubUserId,
    bot: event.review.bot,
    state: event.review.state,
    reviewId: event.review.id,
    at: event.review.submittedAt ?? nowUnixSeconds(),
  })
}

export function recordCheck(
  connection: PullRequestConnection,
  check: StoredCheck
) {
  return repository.applyCheck(
    connection.tenantId,
    connection.repositoryId,
    check.pullRequestNumbers,
    {
      kind: check.kind,
      externalId: check.externalId,
      name: check.name,
      url: check.url,
      headSha: check.headSha,
      state: check.state,
      observedAt: check.observedAt ?? nowUnixSeconds(),
    }
  )
}

export function recordDeployment(
  connection: PullRequestConnection,
  deployment: StoredDeployment
) {
  return repository.applyPreview(connection.tenantId, connection.repositoryId, {
    headSha: deployment.sha,
    provider: deployment.provider,
    environment: deployment.environment,
    url: deployment.url,
    state: deployment.state,
    at: deployment.updatedAt ?? nowUnixSeconds(),
  })
}

export function recordComment(
  connection: PullRequestConnection,
  event: StoredCommentEvent
) {
  return repository.applyComment(
    connection.tenantId,
    connection.repositoryId,
    event.pullRequestNumber,
    { commentId: event.commentId, action: event.action, at: event.at }
  )
}

import { nowUnixSeconds } from '../../platform/timestamps.js'
import {
  attachCodePullRequestToLinks,
  emitPullRequestTriggers,
  linkDeploymentToPullRequestIssues,
  linkGitHubDevelopmentObject,
  type DevelopmentReference,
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
import { derivePullRequestTriggers } from './code.triggers.js'
import { recordCheckEvidence } from './code.check-evidence.js'
import { notifyPullRequestEvents } from './code.notifications.js'
import * as repository from './code.repository.js'

export type PullRequestConnection = {
  tenantId: string
  repositoryId: string
  fullName: string
}

type LinkOptions = {
  /** References parsed from the PR body at receipt or reconcile; never the body. */
  references?: readonly DevelopmentReference[]
  /** The GitHub delivery, so event handling is idempotent per delivery. */
  deliveryId?: string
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
  const { row, applied, before, triggers } = await repository.upsertPullRequest(
    connection.tenantId,
    connection.repositoryId,
    snapshot,
    ...(options.deliveryId ? [{ deliveryId: options.deliveryId }] : [])
  )
  const linkable = { ...connection, fullName }
  await attachCodePullRequestToLinks(linkable, row.url, row.id)
  // A retry after a partial failure reads back the transition persisted with
  // the state, because the stored state alone no longer shows it.
  const pending =
    triggers ?? (applied ? derivePullRequestTriggers(before, row) : [])
  const deliver = options.link !== false && (applied || pending.length > 0)
  if (deliver)
    await linkGitHubDevelopmentObject(linkable, {
      kind: 'pull-request',
      url: row.url,
      externalId: String(row.number),
      label: row.title ?? `PR #${row.number}`,
      state: row.state as 'open' | 'closed' | 'merged',
      branch: row.headBranch ?? undefined,
      title: row.title ?? undefined,
      references: options.references,
      draft: row.draft,
      codePullRequestId: row.id,
    })
  if (deliver) {
    await emitPullRequestTriggers(linkable, row, pending, {
      deliveryId: options.deliveryId,
      actor: { githubUserId: snapshot.authorGithubUserId ?? null },
    })
    await notifyPullRequestEvents(linkable, row, pending)
  }
  return { row, applied }
}

export async function recordReview(
  connection: PullRequestConnection,
  event: StoredReviewEvent,
  options: { deliveryId?: string } = {}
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
  const row = await repository.applyReview(
    connection.tenantId,
    pullRequest.id,
    {
      login: event.review.login,
      githubUserId: event.review.githubUserId,
      bot: event.review.bot,
      state: event.review.state,
      reviewId: event.review.id,
      at: event.review.submittedAt ?? nowUnixSeconds(),
    }
  )
  const triggers = derivePullRequestTriggers(row.previous, row)
  await emitPullRequestTriggers(connection, row, triggers, {
    deliveryId: options.deliveryId,
  })
  await notifyPullRequestEvents(connection, row, triggers)
  return row
}

export async function recordCheck(
  connection: PullRequestConnection,
  check: StoredCheck,
  options: { deliveryId?: string } = {}
) {
  const rows = await repository.applyCheck(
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
  for (const row of rows) {
    const triggers = derivePullRequestTriggers(row.previous, row)
    await emitPullRequestTriggers(connection, row, triggers, {
      deliveryId: options.deliveryId,
    })
    await notifyPullRequestEvents(connection, row, triggers)
    await recordCheckEvidence(row)
  }
  return rows
}

export async function recordDeployment(
  connection: PullRequestConnection,
  deployment: StoredDeployment
) {
  // A deployment to a non-preview host feeds development links only; it must
  // not touch the preview row of an environment with the same name.
  const previewOnly = !deployment.provider && Boolean(deployment.linkUrl)
  const updated = previewOnly
    ? 0
    : await repository.applyPreview(
        connection.tenantId,
        connection.repositoryId,
        {
          headSha: deployment.sha,
          provider: deployment.provider,
          environment: deployment.environment,
          url: deployment.url,
          state: deployment.state,
          at: deployment.updatedAt ?? nowUnixSeconds(),
        }
      )
  await linkDeploymentToPullRequestIssues(connection, deployment)
  return updated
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

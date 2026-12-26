import { isProjectsError } from '../../http/errors.js'
import { getLogger } from '../../platform/logger.js'
import { GitHubProviderError } from '../../providers/github/github-issues.js'
import {
  executeSmartCommitsForPush,
  linkGitHubDevelopmentObject,
  mergedPullRequestSchema,
  processTeamNewForPullRequest,
  SignedMergeRepositoryMismatchError,
} from '../development-links/index.js'
import {
  invalidateLinkedPullRequestChangeSetsForBranch,
  pullRequestChangeSchema,
  refreshLinkedIssuesFromWebhook,
  refreshLinkedPullRequestChangeSets,
  syncIssueInbound,
  syncCommentInbound,
} from '../external-work-items/index.js'
import { countCodeMetric } from '../../platform/code-metrics.js'
import { pushEventSchema } from './code.ingress.js'
import {
  pullRequestSnapshotSchema,
  storedCheckEventSchema,
  storedCommentSchema,
  storedDeploymentSchema,
  storedInstallationRepositoriesSchema,
  storedInstallationSchema,
  storedRepositoryEventSchema,
  storedReviewSchema,
} from './code.events.js'
import * as lifecycle from './code.lifecycle.js'
import { reconcileDocsForSignedMerge } from './code.merge-reconciliation.js'
import {
  recordCheck,
  recordComment,
  recordDeployment,
  recordPullRequest,
  recordReview,
} from './code.pull-requests.js'
import * as repository from './code.repository.js'

const log = getLogger('github-webhooks')

type Receipt = Awaited<ReturnType<typeof repository.pendingWebhooks>>[number]
type Connection = Awaited<
  ReturnType<typeof repository.webhookConnections>
>[number]

/** Actions that can change the files a PR touches; the rest never need a scope refresh. */
const SCOPE_ACTIONS = new Set([
  'opened',
  'reopened',
  'synchronize',
  'edited',
  'closed',
])

function snapshotOf(payload: unknown) {
  const stored =
    payload && typeof payload === 'object' && 'codePullRequest' in payload
      ? (payload as { codePullRequest: unknown }).codePullRequest
      : undefined
  const parsed = pullRequestSnapshotSchema.safeParse(stored)
  return parsed.success ? parsed.data : undefined
}

function skipMismatch(connection: Connection) {
  log.warn({
    msg: 'Skipping signed event for a mismatched repository connection',
    tenantId: connection.tenantId,
    repositoryId: connection.repositoryId,
  })
}

async function processPullRequestUpdated(receipt: Receipt) {
  // Receipts queued before development linking may lack the new fields; they
  // still refresh change sets, just without linking.
  const changed = pullRequestChangeSchema.safeParse(receipt.payload)
  const snapshot = snapshotOf(receipt.payload)
  for (const connection of await repository.webhookConnections(
    receipt.installationId,
    receipt.githubRepositoryId
  )) {
    if (!changed.success || SCOPE_ACTIONS.has(changed.data.action))
      await refreshLinkedPullRequestChangeSets(connection, receipt.payload)
    if (!changed.success) continue
    const pr = changed.data.pull_request
    const action = changed.data.action
    if (snapshot) {
      try {
        const { row } = await recordPullRequest(connection, snapshot, {
          references: pr.references,
          deliveryId: receipt.deliveryId,
        })
        if (pr.teamNewKeys?.length) {
          await processTeamNewForPullRequest(connection, {
            number: pr.number,
            url: row.url,
            title: row.title ?? pr.title,
            state: row.state as 'open' | 'closed' | 'merged',
            draft: row.draft,
            codePullRequestId: row.id,
            teamNewKeys: pr.teamNewKeys,
            authorGithubUserId: snapshot.authorGithubUserId,
          })
        }
      } catch (error) {
        if (!(error instanceof SignedMergeRepositoryMismatchError)) throw error
        skipMismatch(connection)
      }
      continue
    }
    await linkGitHubDevelopmentObject(connection, {
      kind: 'pull-request',
      url: pr.html_url,
      externalId: String(pr.number),
      label: pr.title ?? `PR #${pr.number}`,
      state: action === 'closed' ? 'closed' : 'open',
      branch: pr.head?.ref,
      title: pr.title,
      references: pr.references,
      draft: pr.draft,
      deliveryId: receipt.deliveryId,
    })
    if (pr.teamNewKeys?.length) {
      await processTeamNewForPullRequest(connection, {
        number: pr.number,
        url: pr.html_url,
        title: pr.title,
        state: action === 'closed' ? 'closed' : 'open',
        draft: pr.draft,
        teamNewKeys: pr.teamNewKeys,
      })
    }
  }
}

async function processPush(receipt: Receipt) {
  const parsed = pushEventSchema.safeParse(receipt.payload)
  if (!parsed.success) return
  const branch = parsed.data.ref.slice('refs/heads/'.length)
  for (const connection of await repository.webhookConnections(
    receipt.installationId,
    receipt.githubRepositoryId
  )) {
    await invalidateLinkedPullRequestChangeSetsForBranch(connection, branch)
    // The newest marked commit speaks for the branch. It often arrives before
    // the pull request is opened, so it is kept by branch.
    const mark = parsed.data.commits?.findLast(
      (commit) => commit.agentMark
    )?.agentMark
    if (parsed.data.deleted)
      await repository.deleteBranchAgentMark(connection, branch)
    else if (mark && branch !== connection.defaultBranch)
      await repository.saveBranchAgentMark(connection, branch, mark)
    await linkGitHubDevelopmentObject(connection, {
      kind: 'branch',
      url: `https://github.com/${connection.fullName}/tree/${encodeURIComponent(branch)}`,
      externalId: branch,
      label: branch,
      state: parsed.data.deleted ? 'closed' : 'open',
      branch,
      deliveryId: receipt.deliveryId,
      ...(parsed.data.deleted
        ? {}
        : { triggerOnCreate: 'development.branch.created' as const }),
    })
    const isDefaultBranchPush =
      !parsed.data.deleted &&
      Boolean(connection.defaultBranch) &&
      branch === connection.defaultBranch
    for (const commit of parsed.data.commits ?? []) {
      if (!/^[a-f0-9]{40,64}$/i.test(commit.id)) continue
      await linkGitHubDevelopmentObject(connection, {
        kind: 'commit',
        url: `https://github.com/${connection.fullName}/commit/${commit.id}`,
        externalId: commit.id,
        label: commit.title || commit.id,
        branch,
        references: commit.references,
        deliveryId: receipt.deliveryId,
        // Only a commit that reaches the default branch can complete work, and
        // only through a closing word; the rule engine checks the tier.
        ...(isDefaultBranchPush
          ? { triggerOnCreate: 'development.commit.default-branch' as const }
          : {}),
      })
      if (isDefaultBranchPush && commit.smartCommands?.length) {
        await executeSmartCommitsForPush(connection, {
          id: commit.id,
          authorGithubUserId: commit.authorGithubUserId,
          authorGithubLogin: commit.authorGithubLogin,
          pusherGithubUserId: parsed.data.pusherGithubUserId,
          smartCommands: commit.smartCommands,
        })
      }
    }
  }
}

/** Returns true when generated Docs sections are pending and the receipt must retry. */
async function processMerged(receipt: Receipt) {
  let generatedPending = false
  const snapshot = snapshotOf(receipt.payload)
  // A signed merge is terminal evidence. It changes link state and reconciles
  // Docs for explicitly linked Runs, never acceptance or Run completion.
  for (const connection of await repository.webhookConnections(
    receipt.installationId,
    receipt.githubRepositoryId
  )) {
    // A stale fullName (repository rename) or a foreign tenant connection must
    // not block the connections that do own this PR: mismatch skips one
    // connection, every other throw keeps the receipt retryable.
    try {
      const merged = mergedPullRequestSchema.parse(receipt.payload)
      const pr = merged.pull_request
      if (snapshot) {
        await recordPullRequest(connection, snapshot, {
          references: pr.references,
          deliveryId: receipt.deliveryId,
        })
      } else {
        await linkGitHubDevelopmentObject(connection, {
          kind: 'pull-request',
          url: pr.html_url,
          externalId: String(pr.number),
          label: pr.title ?? `PR #${pr.number}`,
          state: 'merged',
          branch: pr.head.ref,
          title: pr.title,
          references: pr.references,
          draft: pr.draft,
          deliveryId: receipt.deliveryId,
        })
      }
      const pending = await reconcileDocsForSignedMerge(
        connection,
        receipt.payload
      )
      generatedPending = pending || generatedPending
    } catch (error) {
      if (!(error instanceof SignedMergeRepositoryMismatchError)) throw error
      skipMismatch(connection)
    }
  }
  return generatedPending
}

async function forEachConnection(
  receipt: Receipt,
  action: (connection: Connection) => Promise<unknown>
) {
  for (const connection of await repository.webhookConnections(
    receipt.installationId,
    receipt.githubRepositoryId
  )) {
    try {
      await action(connection)
    } catch (error) {
      if (!(error instanceof SignedMergeRepositoryMismatchError)) throw error
      skipMismatch(connection)
    }
  }
}

async function processReceipt(receipt: Receipt) {
  switch (receipt.eventKind) {
    case 'pull-request-updated':
      return processPullRequestUpdated(receipt)
    case 'push-updated':
      return processPush(receipt)
    case 'pull-request-review': {
      const parsed = storedReviewSchema.safeParse(receipt.payload)
      if (parsed.success)
        await forEachConnection(receipt, (connection) =>
          recordReview(connection, parsed.data, {
            deliveryId: receipt.deliveryId,
          })
        )
      return
    }
    case 'check': {
      const parsed = storedCheckEventSchema.safeParse(receipt.payload)
      if (parsed.success)
        await forEachConnection(receipt, (connection) =>
          recordCheck(connection, parsed.data.check, {
            deliveryId: receipt.deliveryId,
          })
        )
      return
    }
    case 'deployment-status': {
      const parsed = storedDeploymentSchema.safeParse(receipt.payload)
      if (parsed.success)
        await forEachConnection(receipt, (connection) =>
          recordDeployment(connection, parsed.data.deployment)
        )
      return
    }
    case 'installation': {
      const parsed = storedInstallationSchema.safeParse(receipt.payload)
      if (parsed.success)
        await lifecycle.applyInstallationEvent(
          receipt.installationId,
          parsed.data
        )
      return
    }
    case 'installation-repositories': {
      const parsed = storedInstallationRepositoriesSchema.safeParse(
        receipt.payload
      )
      if (parsed.success)
        await lifecycle.applyInstallationRepositories(
          receipt.installationId,
          parsed.data
        )
      return
    }
    case 'repository': {
      const parsed = storedRepositoryEventSchema.safeParse(receipt.payload)
      if (parsed.success)
        await lifecycle.applyRepositoryEvent(
          receipt.installationId,
          receipt.githubRepositoryId,
          parsed.data
        )
      return
    }
    case 'pull-request-comment': {
      const parsed = storedCommentSchema.safeParse(receipt.payload)
      if (parsed.success)
        await forEachConnection(receipt, (connection) =>
          recordComment(connection, parsed.data)
        )
      return
    }
    case 'issue-comment': {
      const payloadRec = receipt.payload as Record<string, unknown> | null
      if (!payloadRec?.commentId) return
      return syncCommentInbound(
        receipt.installationId,
        receipt.githubRepositoryId,
        receipt.externalId,
        {
          action:
            typeof payloadRec.action === 'string'
              ? payloadRec.action
              : 'created',
          commentId: String(payloadRec.commentId),
          issueNumber:
            typeof payloadRec.issueNumber === 'number'
              ? payloadRec.issueNumber
              : undefined,
        }
      )
    }
    case 'issues':
    default: {
      const payloadRec = receipt.payload as Record<string, unknown> | null
      return syncIssueInbound(
        receipt.installationId,
        receipt.githubRepositoryId,
        receipt.externalId,
        typeof payloadRec?.action === 'string' ? payloadRec.action : undefined
      )
    }
  }
}

/**
 * Claims and processes a bounded batch. Provider failures leave the receipt
 * pending with backoff; any other failure also retries and then surfaces.
 */
export async function processPendingWebhooks() {
  let processed = 0
  for (const receipt of await repository.pendingWebhooks()) {
    if (!(await repository.claimWebhook(receipt.deliveryId))) continue
    try {
      // Retention clears payloads; there is nothing left to apply.
      if (receipt.eventKind === 'pull-request-merged' && receipt.payload) {
        if (await processMerged(receipt)) {
          await repository.retryWebhook(
            receipt.deliveryId,
            receipt.attempts + 1
          )
          continue
        }
      } else if (
        receipt.payload !== null ||
        receipt.eventKind === 'issues' ||
        receipt.eventKind === 'issue-comment'
      ) {
        await processReceipt(receipt)
      }
      await repository.completeWebhook(receipt.deliveryId)
      processed++
    } catch (error) {
      await repository.retryWebhook(receipt.deliveryId, receipt.attempts + 1)
      const rateLimited =
        error instanceof GitHubProviderError &&
        error.code === 'projects/github-rate-limited'
      countCodeMetric(rateLimited ? 'rate-limit.pressure' : 'webhook.failed', {
        event: receipt.eventKind,
        code: error instanceof GitHubProviderError ? error.code : 'internal',
      })
      if (!(error instanceof GitHubProviderError)) throw error
    }
  }
  return processed
}

export { isProjectsError }

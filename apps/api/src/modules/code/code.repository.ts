import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import type { AgentMark } from './code.agent-marks.js'
import type { PullRequestSnapshot } from './code.events.js'
import type { PullRequestTrigger } from '../development-links/index.js'
import { derivePullRequestTriggers } from './code.triggers.js'
import { computeChecksRollup, computeReviewRollup } from './code.rollup.js'

const now = () => BigInt(nowUnixSeconds())
const RETENTION_SECONDS = 30 * 24 * 60 * 60

export type ReceiptKind =
  | 'issues'
  | 'pull-request-merged'
  | 'pull-request-updated'
  | 'push-updated'
  | 'pull-request-review'
  | 'check'
  | 'deployment-status'
  | 'installation'
  | 'installation-repositories'
  | 'repository'
  | 'issue-comment'
  | 'pull-request-comment'

/* Webhook receipts: the durable queue, lease and retry. */

export async function enqueueWebhook(
  deliveryId: string,
  installationId: string,
  githubRepositoryId: string,
  externalId: string,
  payload?: Prisma.InputJsonObject,
  eventKind: ReceiptKind = 'pull-request-merged'
) {
  await prisma.gitHubWebhookReceipt.createMany({
    data: [
      {
        deliveryId,
        installationId,
        githubRepositoryId,
        externalId,
        // The default kind is the legacy "issues" receipt, which has no payload.
        ...(payload || eventKind !== 'pull-request-merged'
          ? { eventKind, ...(payload ? { payload } : {}) }
          : {}),
        nextAttemptAt: now(),
        createdAt: now(),
      },
    ],
    skipDuplicates: true,
  })
  return prisma.gitHubWebhookReceipt.findUniqueOrThrow({
    where: { deliveryId },
  })
}
export async function claimWebhook(deliveryId: string) {
  const claimed = await prisma.gitHubWebhookReceipt.updateMany({
    where: { deliveryId, status: 'pending', nextAttemptAt: { lte: now() } },
    data: { nextAttemptAt: now() + 300n },
  })
  return claimed.count === 1
}
export const pendingWebhooks = () =>
  prisma.gitHubWebhookReceipt.findMany({
    where: { status: 'pending', nextAttemptAt: { lte: now() } },
    orderBy: { createdAt: 'asc' },
    take: 2,
  })
export const completeWebhook = (deliveryId: string) =>
  prisma.gitHubWebhookReceipt.update({
    where: { deliveryId },
    data: { status: 'processed' },
  })
export const retryWebhook = (deliveryId: string, attempts: number) =>
  prisma.gitHubWebhookReceipt.update({
    where: { deliveryId },
    data: {
      attempts,
      nextAttemptAt:
        now() + BigInt(Math.min(3600, 60 * 2 ** Math.min(attempts, 6))),
    },
  })

/**
 * Receipt retention. Processed receipts older than 30 days are deleted (until
 * then they de-duplicate replays). Payloads on any older receipt are cleared,
 * so an unprocessed receipt never holds provider data past the window.
 * Previews past their display window are removed in the same pass.
 */
export async function purgeReceipts(at = nowUnixSeconds()) {
  const cutoff = BigInt(at - RETENTION_SECONDS)
  const deleted = await prisma.gitHubWebhookReceipt.deleteMany({
    where: { status: 'processed', createdAt: { lt: cutoff } },
  })
  const cleared = await prisma.gitHubWebhookReceipt.updateMany({
    where: { createdAt: { lt: cutoff }, payload: { not: Prisma.DbNull } },
    data: { payload: Prisma.DbNull },
  })
  const previews = await prisma.codePullRequestPreview.deleteMany({
    where: { lastActivityAt: { lt: cutoff } },
  })
  return {
    deleted: deleted.count,
    cleared: cleared.count,
    previews: previews.count,
  }
}

/* Installations and repository connections. */

export const webhookConnections = (
  installationId: string,
  githubRepositoryId: string
) =>
  prisma.gitHubRepositoryConnection.findMany({
    where: { installationId, githubRepositoryId },
  })
export const getInstallation = (installationId: string) =>
  prisma.gitHubWorkspaceInstallation.findUnique({ where: { installationId } })
export const updateInstallation = (
  installationId: string,
  data: Prisma.GitHubWorkspaceInstallationUpdateInput
) =>
  prisma.gitHubWorkspaceInstallation.update({
    where: { installationId },
    data,
  })
/** An uninstall keeps every connection and link; it only disables the connections. */
export const disableInstallationConnections = (
  installationId: string,
  removedAt: bigint
) =>
  prisma.gitHubRepositoryConnection.updateMany({
    where: { installationId, enabled: true },
    data: { enabled: false, removedAt, updatedAt: now() },
  })
export const updateRepositoryConnections = (
  installationId: string,
  githubRepositoryId: string,
  data: Prisma.GitHubRepositoryConnectionUpdateManyMutationInput
) =>
  prisma.gitHubRepositoryConnection.updateMany({
    where: { installationId, githubRepositoryId },
    data: { ...data, updatedAt: now() },
  })
export const updateConnectionName = (
  tenantId: string,
  repositoryId: string,
  fullName: string
) =>
  prisma.gitHubRepositoryConnection.updateMany({
    where: { tenantId, repositoryId },
    data: { fullName, updatedAt: now() },
  })
export const getConnectionState = (tenantId: string, repositoryId: string) =>
  prisma.gitHubRepositoryConnection.findFirst({
    where: { tenantId, repositoryId },
    include: { installation: true },
  })
export const listConnections = (tenantId: string) =>
  prisma.gitHubRepositoryConnection.findMany({
    where: { tenantId },
    include: { installation: true },
    orderBy: { fullName: 'asc' },
    take: 500,
  })

/* Pull requests. */

type Tx = Prisma.TransactionClient
const SNAPSHOT_FIELDS = (snapshot: PullRequestSnapshot) => ({
  url: snapshot.url,
  title: snapshot.title ?? null,
  draft: snapshot.draft,
  authorLogin: snapshot.authorLogin,
  authorIsBot: snapshot.authorIsBot,
  baseBranch: snapshot.baseBranch,
  headBranch: snapshot.headBranch,
  headSha: snapshot.headSha,
})

/** Serializes every mutation of one pull request and its children. */
async function lockPullRequest(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM code_pull_requests WHERE id = ${id} FOR UPDATE`
}

/**
 * Rollups are derived from reviewers and from checks of the current head SHA
 * only, so a new head with no checks reads UNKNOWN and old green checks never count.
 */
const factsOf = (row: {
  state: string
  draft: boolean
  reviewState: string
  checksState: string
  mergeableState: string | null
}) => ({
  state: row.state,
  draft: row.draft,
  reviewState: row.reviewState,
  checksState: row.checksState,
  mergeableState: row.mergeableState,
})

/** Returns the updated row and `previous`: the facts before this recompute. */
async function recomputeRollup(tx: Tx, pullRequestId: string) {
  const pullRequest = await tx.codePullRequest.findUniqueOrThrow({
    where: { id: pullRequestId },
  })
  const previous = factsOf(pullRequest)
  const [reviewers, checks] = await Promise.all([
    tx.codePullRequestReviewer.findMany({
      where: { pullRequestId },
      select: { state: true, bot: true, kind: true },
    }),
    pullRequest.headSha
      ? tx.codePullRequestCheck.findMany({
          where: { pullRequestId, headSha: pullRequest.headSha },
          select: { name: true, state: true, url: true },
          orderBy: { name: 'asc' },
          take: 1000,
        })
      : Promise.resolve([]),
  ])
  const unresolved = checks.filter(
    (check) => check.state === 'FAILING' || check.state === 'PENDING'
  )
  const updated = await tx.codePullRequest.update({
    where: { id: pullRequestId },
    data: {
      reviewState: computeReviewRollup(
        reviewers.map((reviewer) => ({
          state: reviewer.state,
          bot: reviewer.bot || reviewer.kind === 'team',
        }))
      ),
      checksState: computeChecksRollup(checks.map((check) => check.state)),
      checksTotal: checks.length,
      checksPending: checks.filter((check) => check.state === 'PENDING').length,
      checksFailed: checks.filter((check) => check.state === 'FAILING').length,
      checksHeadSha: pullRequest.headSha,
      checksDetail: unresolved.slice(0, 20).map((check) => ({
        name: check.name,
        status: check.state === 'FAILING' ? 'failing' : 'pending',
        url: check.url,
      })),
      updatedAt: now(),
    },
  })
  return Object.assign(updated, { previous })
}

/** A request overrides an older state only; a review at the same second wins. */
async function syncRequestedReviewers(
  tx: Tx,
  pullRequest: { id: string; tenantId: string },
  users: PullRequestSnapshot['requestedReviewers'],
  teams: readonly string[],
  at: bigint
) {
  const requested = [
    ...users.map((reviewer) => ({ ...reviewer, kind: 'user' })),
    ...teams.map((slug) => ({
      login: `team:${slug}`,
      githubUserId: null,
      bot: false,
      kind: 'team',
    })),
  ]
  const logins = new Set(requested.map((reviewer) => reviewer.login))
  for (const reviewer of requested) {
    const existing = await tx.codePullRequestReviewer.findUnique({
      where: {
        pullRequestId_login: {
          pullRequestId: pullRequest.id,
          login: reviewer.login,
        },
      },
    })
    if (existing && existing.stateAt >= at) continue
    const data = {
      kind: reviewer.kind,
      githubUserId: reviewer.githubUserId,
      bot: reviewer.bot,
      state: 'PENDING',
      reviewId: null,
      stateAt: at,
      updatedAt: now(),
    }
    await tx.codePullRequestReviewer.upsert({
      where: {
        pullRequestId_login: {
          pullRequestId: pullRequest.id,
          login: reviewer.login,
        },
      },
      create: {
        id: generateId('codePullRequestReviewer'),
        tenantId: pullRequest.tenantId,
        pullRequestId: pullRequest.id,
        login: reviewer.login,
        ...data,
      },
      update: data,
    })
  }
  // A request that is no longer listed was withdrawn or fulfilled.
  await tx.codePullRequestReviewer.deleteMany({
    where: {
      pullRequestId: pullRequest.id,
      state: 'PENDING',
      stateAt: { lte: at },
      login: { notIn: [...logins] },
    },
  })
}

/** What the body said when it was last seen. A set-by-hand name is separate. */
function bodyFactFields({ bodyFacts }: PullRequestSnapshot) {
  if (!bodyFacts) return {}
  return {
    bodyAgentKey: bodyFacts.mark?.agent ?? null,
    bodyAgentEvidence: bodyFacts.mark?.evidence ?? null,
    statedIssueKeys: bodyFacts.issueKeys,
  }
}

/**
 * Applies one pull request observation if it is not older than the stored
 * `lastEventAt`. Merged is sticky. Used by webhooks and by reconcile alike.
 */
export async function upsertPullRequest(
  tenantId: string,
  repositoryId: string,
  snapshot: PullRequestSnapshot,
  options: { deliveryId?: string } = {}
) {
  return prisma.$transaction(async (tx) => {
    const stamp = now()
    const key = { tenantId, repositoryId, number: snapshot.number }
    const created = await tx.codePullRequest.createMany({
      data: [
        {
          id: generateId('codePullRequest'),
          ...key,
          ...SNAPSHOT_FIELDS(snapshot),
          ...bodyFactFields(snapshot),
          state: snapshot.state,
          mergeCommitSha: snapshot.mergeCommitSha,
          additions: snapshot.additions,
          deletions: snapshot.deletions,
          changedFiles: snapshot.changedFiles,
          mergeable: snapshot.mergeable ?? null,
          mergeableState: snapshot.mergeableState ?? null,
          latestActivityAt: BigInt(snapshot.updatedAt),
          lastSyncedAt: stamp,
          lastEventAt: BigInt(snapshot.updatedAt),
          openedAt: bigintOrNull(snapshot.openedAt),
          closedAt: bigintOrNull(snapshot.closedAt),
          mergedAt: bigintOrNull(snapshot.mergedAt),
          createdAt: stamp,
          updatedAt: stamp,
        },
      ],
      skipDuplicates: true,
    })
    const current = await tx.codePullRequest.findUniqueOrThrow({
      where: { tenantId_repositoryId_number: key },
    })
    await lockPullRequest(tx, current.id)
    const locked = await tx.codePullRequest.findUniqueOrThrow({
      where: { id: current.id },
    })
    const at = BigInt(snapshot.updatedAt)
    let applied = created.count === 1
    const before = applied ? null : factsOf(locked)
    if (!applied && locked.lastEventAt <= at) {
      applied = true
      const sticky = locked.state === 'merged'
      const headChanged = locked.headSha !== snapshot.headSha
      await tx.codePullRequest.update({
        where: { id: locked.id },
        data: {
          ...SNAPSHOT_FIELDS(snapshot),
          ...bodyFactFields(snapshot),
          state: sticky ? 'merged' : snapshot.state,
          mergeCommitSha: snapshot.mergeCommitSha ?? locked.mergeCommitSha,
          additions: snapshot.additions ?? locked.additions,
          deletions: snapshot.deletions ?? locked.deletions,
          changedFiles: snapshot.changedFiles ?? locked.changedFiles,
          // GitHub often reports mergeability as unknown; keep what was known.
          mergeable: snapshot.mergeable ?? locked.mergeable,
          mergeableState: snapshot.mergeableState ?? locked.mergeableState,
          latestActivityAt:
            locked.latestActivityAt && locked.latestActivityAt > at
              ? locked.latestActivityAt
              : at,
          lastSyncedAt: stamp,
          lastEventAt: at,
          openedAt: bigintOrNull(snapshot.openedAt) ?? locked.openedAt,
          closedAt: sticky
            ? locked.closedAt
            : (bigintOrNull(snapshot.closedAt) ?? null),
          mergedAt: bigintOrNull(snapshot.mergedAt) ?? locked.mergedAt,
          updatedAt: stamp,
        },
      })
      if (headChanged)
        await tx.codePullRequestCheck.deleteMany({
          where: {
            pullRequestId: locked.id,
            headSha: { not: snapshot.headSha },
          },
        })
    }
    if (applied)
      await syncRequestedReviewers(
        tx,
        { id: locked.id, tenantId },
        snapshot.requestedReviewers,
        snapshot.requestedTeams ?? [],
        at
      )
    const row = await recomputeRollup(tx, locked.id)
    // The transition is persisted with the state it describes. After a partial
    // failure the retry reads it back: its own `before` already equals `after`.
    const triggers = options.deliveryId
      ? await persistDerivedTriggers(
          tx,
          options.deliveryId,
          applied ? derivePullRequestTriggers(before, row) : []
        )
      : undefined
    return { row, applied, before, triggers }
  })
}

export async function persistDerivedTriggers(
  tx: Prisma.TransactionClient,
  deliveryId: string,
  derived: PullRequestTrigger[]
): Promise<PullRequestTrigger[]> {
  const receipt = await tx.gitHubWebhookReceipt.findUnique({
    where: { deliveryId },
    select: { payload: true },
  })
  if (!receipt) return derived
  const payload =
    receipt.payload &&
    typeof receipt.payload === 'object' &&
    !Array.isArray(receipt.payload)
      ? receipt.payload
      : {}
  const stored = (payload as { derivedTriggers?: unknown }).derivedTriggers
  if (Array.isArray(stored))
    return stored.filter(
      (item): item is PullRequestTrigger => typeof item === 'string'
    )
  await tx.gitHubWebhookReceipt.update({
    where: { deliveryId },
    data: { payload: { ...payload, derivedTriggers: derived } },
  })
  return derived
}

const bigintOrNull = (value: number | null) =>
  value === null ? null : BigInt(value)

export const findPullRequest = (
  tenantId: string,
  repositoryId: string,
  number: number
) =>
  prisma.codePullRequest.findUnique({
    where: { tenantId_repositoryId_number: { tenantId, repositoryId, number } },
  })

export type ReviewInput = {
  login: string
  githubUserId: string | null
  bot: boolean
  state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED'
  reviewId: string
  at: number
}

/** Latest review per reviewer; comment-only reviews never override a verdict. */
export async function applyReview(
  tenantId: string,
  pullRequestId: string,
  input: ReviewInput
) {
  return prisma.$transaction(async (tx) => {
    await lockPullRequest(tx, pullRequestId)
    const at = BigInt(input.at)
    const where = {
      pullRequestId_login: { pullRequestId, login: input.login },
    }
    const existing = await tx.codePullRequestReviewer.findUnique({ where })
    const base = {
      githubUserId: input.githubUserId,
      bot: input.bot,
      updatedAt: now(),
    }
    if (input.state === 'DISMISSED') {
      // Only the dismissal of the review currently counted changes anything.
      if (existing?.reviewId === input.reviewId)
        await tx.codePullRequestReviewer.update({
          where,
          data: { ...base, state: 'DISMISSED' },
        })
    } else if (!existing) {
      await tx.codePullRequestReviewer.create({
        data: {
          id: generateId('codePullRequestReviewer'),
          tenantId,
          pullRequestId,
          login: input.login,
          ...base,
          state: input.state,
          reviewId: input.reviewId,
          stateAt: at,
        },
      })
    } else if (existing.stateAt <= at) {
      const verdict = input.state !== 'COMMENTED'
      // A comment only fulfils a pending request.
      if (verdict || existing.state === 'PENDING')
        await tx.codePullRequestReviewer.update({
          where,
          data: {
            ...base,
            state: input.state,
            reviewId: input.reviewId,
            stateAt: at,
          },
        })
    }
    return recomputeRollup(tx, pullRequestId)
  })
}

export type CheckInput = {
  kind: string
  externalId: string
  name: string
  url?: string | null
  headSha: string
  state: string
  observedAt: number
}

/**
 * Stores the check against each pull request it belongs to. The rollup counts
 * only the stored head SHA, so a check for another SHA changes nothing yet.
 */
export async function applyCheck(
  tenantId: string,
  repositoryId: string,
  pullRequestNumbers: readonly number[],
  input: CheckInput
) {
  const candidates = await prisma.codePullRequest.findMany({
    where: {
      tenantId,
      repositoryId,
      ...(pullRequestNumbers.length
        ? { number: { in: [...pullRequestNumbers] } }
        : { headSha: input.headSha }),
    },
    select: { id: true },
    take: 20,
  })
  const results = []
  for (const candidate of candidates)
    results.push(
      await prisma.$transaction(async (tx) => {
        await lockPullRequest(tx, candidate.id)
        const where = {
          pullRequestId_kind_externalId: {
            pullRequestId: candidate.id,
            kind: input.kind,
            externalId: input.externalId,
          },
        }
        const existing = await tx.codePullRequestCheck.findUnique({ where })
        const at = BigInt(input.observedAt)
        const stale =
          existing &&
          (existing.observedAt > at ||
            // A delayed "in progress" must not undo a completed result of the same second.
            (existing.observedAt === at &&
              input.state === 'PENDING' &&
              existing.state !== 'PENDING'))
        if (!stale) {
          const data = {
            headSha: input.headSha,
            name: input.name,
            url: input.url ?? null,
            state: input.state,
            observedAt: at,
            updatedAt: now(),
          }
          await tx.codePullRequestCheck.upsert({
            where,
            create: {
              id: generateId('codePullRequestCheck'),
              tenantId,
              pullRequestId: candidate.id,
              kind: input.kind,
              externalId: input.externalId,
              ...data,
            },
            update: data,
          })
        }
        return recomputeRollup(tx, candidate.id)
      })
    )
  return results
}

export type PreviewInput = {
  headSha: string
  provider: string | null
  environment: string
  url: string | null
  state: string
  at: number
}

/** Previews attach to pull requests whose current head SHA is the deployed SHA. */
export async function applyPreview(
  tenantId: string,
  repositoryId: string,
  input: PreviewInput
) {
  const candidates = await prisma.codePullRequest.findMany({
    where: { tenantId, repositoryId, headSha: input.headSha },
    select: { id: true },
    take: 20,
  })
  const at = BigInt(input.at)
  for (const candidate of candidates)
    await prisma.$transaction(async (tx) => {
      await lockPullRequest(tx, candidate.id)
      if (!input.provider || !input.url) {
        await tx.codePullRequestPreview.updateMany({
          where: {
            pullRequestId: candidate.id,
            environment: input.environment,
            lastActivityAt: { lte: at },
          },
          data: { state: input.state, lastActivityAt: at, updatedAt: now() },
        })
        return
      }
      const where = {
        pullRequestId_provider_environment: {
          pullRequestId: candidate.id,
          provider: input.provider,
          environment: input.environment,
        },
      }
      const existing = await tx.codePullRequestPreview.findUnique({ where })
      if (existing && existing.lastActivityAt > at) return
      const data = {
        headSha: input.headSha,
        url: input.url,
        state: input.state,
        lastActivityAt: at,
        updatedAt: now(),
      }
      await tx.codePullRequestPreview.upsert({
        where,
        create: {
          id: generateId('codePullRequestPreview'),
          tenantId,
          pullRequestId: candidate.id,
          provider: input.provider,
          environment: input.environment,
          ...data,
        },
        update: data,
      })
    })
  return candidates.length
}

const pullRequestInclude = {
  reviewers: { orderBy: { login: 'asc' }, take: 100 },
  checks: { orderBy: { name: 'asc' }, take: 300 },
  previews: { orderBy: { lastActivityAt: 'desc' }, take: 20 },
} satisfies Prisma.CodePullRequestInclude

export const getPullRequestDetail = (
  tenantId: string,
  repositoryId: string,
  number: number
) =>
  prisma.codePullRequest.findUnique({
    where: { tenantId_repositoryId_number: { tenantId, repositoryId, number } },
    include: pullRequestInclude,
  })
export const getPullRequestDetailById = (tenantId: string, id: string) =>
  prisma.codePullRequest.findFirst({
    where: { tenantId, id },
    include: pullRequestInclude,
  })
export const getProject = (tenantId: string, projectId: string) =>
  prisma.project.findFirst({
    where: { tenantId, id: projectId },
    select: { id: true },
  })
export const isPullRequestInProject = async (
  tenantId: string,
  projectId: string,
  pr: { id: string; repositoryId: string }
) => {
  const projectRepo = await prisma.projectRepository.findFirst({
    where: { tenantId, projectId, repositoryId: pr.repositoryId },
  })
  if (projectRepo) return true
  const linked = await prisma.workItemDevelopmentLink.findFirst({
    where: {
      tenantId,
      codePullRequestId: pr.id,
      workItem: { projectId },
    },
  })
  return Boolean(linked)
}
export const listPullRequestsByIds = (tenantId: string, ids: string[]) =>
  prisma.codePullRequest.findMany({
    where: { tenantId, id: { in: ids } },
    include: pullRequestInclude,
    orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    take: 50,
  })
export type PullRequestDetail = NonNullable<
  Awaited<ReturnType<typeof getPullRequestDetail>>
>

/* GitHub account to Projects user links. */

export const listUserLinks = (tenantId: string) =>
  prisma.gitHubUserLink.findMany({
    where: { tenantId },
    orderBy: [{ githubLogin: 'asc' }, { id: 'asc' }],
    take: 500,
  })
export const getUserLink = (tenantId: string, id: string) =>
  prisma.gitHubUserLink.findFirst({ where: { tenantId, id } })
export const findUserLinkByGitHubId = (
  tenantId: string,
  githubUserId: string
) =>
  prisma.gitHubUserLink.findUnique({
    where: { tenantId_githubUserId: { tenantId, githubUserId } },
  })
export const createUserLink = (data: {
  tenantId: string
  userId: string
  githubUserId: string
  githubLogin: string
  createdBy: string
}) =>
  prisma.gitHubUserLink.create({
    data: { id: generateId('githubUserLink'), ...data, createdAt: now() },
  })
export const updateUserLink = (
  tenantId: string,
  id: string,
  data: { userId?: string; githubUserId?: string; githubLogin?: string }
) => prisma.gitHubUserLink.update({ where: { id, tenantId }, data })
export const deleteUserLink = (tenantId: string, id: string) =>
  prisma.gitHubUserLink.deleteMany({ where: { tenantId, id } })

export type CommentInput = {
  commentId: string
  action: 'created' | 'edited' | 'deleted'
  at: number
}

/** Counts distinct comment ids and tracks activity time. Never stores text. */
export async function applyComment(
  tenantId: string,
  repositoryId: string,
  number: number,
  input: CommentInput
) {
  const pullRequest = await findPullRequest(tenantId, repositoryId, number)
  if (!pullRequest) return null
  return prisma.$transaction(async (tx) => {
    await lockPullRequest(tx, pullRequest.id)
    if (input.action === 'deleted')
      await tx.codePullRequestComment.deleteMany({
        where: { pullRequestId: pullRequest.id, commentId: input.commentId },
      })
    else
      await tx.codePullRequestComment.createMany({
        data: [
          {
            id: generateId('codePullRequestComment'),
            tenantId,
            pullRequestId: pullRequest.id,
            commentId: input.commentId,
            createdAt: BigInt(input.at),
          },
        ],
        skipDuplicates: true,
      })
    const commentCount = await tx.codePullRequestComment.count({
      where: { pullRequestId: pullRequest.id },
    })
    const at = BigInt(input.at)
    return tx.codePullRequest.update({
      where: { id: pullRequest.id },
      data: {
        commentCount,
        latestActivityAt:
          pullRequest.latestActivityAt && pullRequest.latestActivityAt > at
            ? pullRequest.latestActivityAt
            : at,
        updatedAt: now(),
      },
    })
  })
}

/* Development automation helpers. */

export const getProjectGitHubConfig = (tenantId: string, projectId: string) =>
  prisma.gitHubProjectConfig.findFirst({ where: { tenantId, projectId } })

export const getPullRequestById = (tenantId: string, id: string) =>
  prisma.codePullRequest.findFirst({ where: { tenantId, id } })

export const findLinkback = (workItemId: string, pullRequestId: string) =>
  prisma.developmentLinkback.findUnique({
    where: { workItemId_pullRequestId: { workItemId, pullRequestId } },
  })

export const saveLinkback = (data: {
  tenantId: string
  workItemId: string
  pullRequestId: string
  commentId: string
}) =>
  prisma.developmentLinkback.upsert({
    where: {
      workItemId_pullRequestId: {
        workItemId: data.workItemId,
        pullRequestId: data.pullRequestId,
      },
    },
    create: {
      id: generateId('developmentLinkback'),
      ...data,
      createdAt: now(),
    },
    update: {},
  })

/** Audit record on the Issue's activity log for provider-side effects. */
export const recordIssueActivity = (data: {
  tenantId: string
  issueId: string
  actor: { type: 'user' | 'system'; id: string | null }
  eventType: string
  metadata: Record<string, string | number | boolean | null>
}) =>
  prisma.activityEvent.create({
    data: {
      id: generateId('activityEvent'),
      tenantId: data.tenantId,
      actorType: data.actor.type,
      actorId: data.actor.id,
      entityType: 'issue',
      entityId: data.issueId,
      eventType: data.eventType,
      metadata: data.metadata,
      createdAt: now(),
    },
  })

/* Merge from Projects. */

/** A Project that opted in to merging for this repository. */
export const findMergeEnabledConfig = (
  tenantId: string,
  repositoryId: string
) =>
  prisma.gitHubProjectConfig.findFirst({
    where: {
      tenantId,
      primaryRepositoryId: repositoryId,
      allowMergeFromProjects: true,
    },
    select: { projectId: true },
  })
export const findUserLinkByUserId = (tenantId: string, userId: string) =>
  prisma.gitHubUserLink.findUnique({
    where: { tenantId_userId: { tenantId, userId } },
  })
/** Audit row. Metadata holds ids, SHAs and codes only; never tokens or text. */
export const recordMergeAudit = (params: {
  tenantId: string
  actorUserId: string
  pullRequestId: string
  eventType: 'code.pull_request.merged' | 'code.pull_request.merge_rejected'
  metadata: Record<string, string | number | boolean | null>
}) =>
  prisma.activityEvent.create({
    data: {
      id: generateId('activityEvent'),
      tenantId: params.tenantId,
      actorType: 'user',
      actorId: params.actorUserId,
      entityType: 'pull_request',
      entityId: params.pullRequestId,
      eventType: params.eventType,
      metadata: params.metadata,
      createdAt: now(),
    },
  })
/** One query for the repositories (among `repositoryIds`) that allow merging. */
export const listMergeEnabledRepositoryIds = async (
  tenantId: string,
  repositoryIds: string[]
) =>
  new Set(
    (
      await prisma.gitHubProjectConfig.findMany({
        where: {
          tenantId,
          allowMergeFromProjects: true,
          primaryRepositoryId: { in: repositoryIds },
        },
        select: { primaryRepositoryId: true },
      })
    ).flatMap((c) => (c.primaryRepositoryId ? [c.primaryRepositoryId] : []))
  )

export function saveBranchAgentMark(
  { tenantId, repositoryId }: { tenantId: string; repositoryId: string },
  branch: string,
  mark: AgentMark
) {
  const key = { tenantId, repositoryId, branch }
  const data = {
    agentKey: mark.agent,
    evidence: mark.evidence,
    markedAt: now(),
  }
  return prisma.codeBranchAgentMark.upsert({
    where: { tenantId_repositoryId_branch: key },
    create: { ...key, ...data },
    update: data,
  })
}

export function deleteBranchAgentMark(
  { tenantId, repositoryId }: { tenantId: string; repositoryId: string },
  branch: string
) {
  return prisma.codeBranchAgentMark.deleteMany({
    where: { tenantId, repositoryId, branch },
  })
}

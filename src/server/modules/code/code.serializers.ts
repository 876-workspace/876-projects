import { nullableFromDbUnixSeconds } from '../../platform/timestamps.js'
import { isPreviewDisplayed } from './code.rollup.js'
import type { PullRequestDetail } from './code.repository.js'

export function serializeCodePullRequest(
  row: PullRequestDetail,
  now = Math.floor(Date.now() / 1000)
) {
  const failing = Array.isArray(row.checksDetail) ? row.checksDetail : []
  return {
    object: 'code-pull-request' as const,
    id: row.id,
    tenantId: row.tenantId,
    repositoryId: row.repositoryId,
    number: row.number,
    url: row.url,
    title: row.title,
    state: row.state,
    draft: row.draft,
    author: row.authorLogin
      ? { login: row.authorLogin, bot: row.authorIsBot }
      : null,
    authorLogin: row.authorLogin,
    baseBranch: row.baseBranch,
    headBranch: row.headBranch,
    headSha: row.headSha,
    mergeCommitSha: row.mergeCommitSha,
    mergeable: row.mergeable,
    mergeableState: row.mergeableState,
    stats: {
      additions: row.additions,
      deletions: row.deletions,
      changedFiles: row.changedFiles,
    },
    commentCount: row.commentCount,
    latestActivityAt: nullableFromDbUnixSeconds(row.latestActivityAt),
    reviewState: row.reviewState,
    reviewers: row.reviewers.map((reviewer) => ({
      login: reviewer.login,
      kind: reviewer.kind,
      githubUserId: reviewer.githubUserId,
      bot: reviewer.bot,
      state: reviewer.state,
      updatedAt: Number(reviewer.stateAt),
    })),
    checksState: row.checksState,
    checks: {
      state: row.checksState,
      total: row.checksTotal,
      pending: row.checksPending,
      failed: row.checksFailed,
      headSha: row.checksHeadSha,
      unresolved: failing,
    },
    previews: row.previews
      .filter(
        (preview) =>
          preview.headSha === row.headSha &&
          preview.state === 'success' &&
          isPreviewDisplayed(Number(preview.lastActivityAt), now)
      )
      .map((preview) => ({
        provider: preview.provider,
        environment: preview.environment,
        url: preview.url,
        lastActivityAt: Number(preview.lastActivityAt),
      })),
    openedAt: nullableFromDbUnixSeconds(row.openedAt),
    closedAt: nullableFromDbUnixSeconds(row.closedAt),
    mergedAt: nullableFromDbUnixSeconds(row.mergedAt),
    lastEventAt: Number(row.lastEventAt),
    lastSyncedAt: nullableFromDbUnixSeconds(row.lastSyncedAt),
    updatedAt: Number(row.updatedAt),
  }
}
export type SerializedCodePullRequest = ReturnType<
  typeof serializeCodePullRequest
>

type ConnectionRow = Awaited<
  ReturnType<typeof import('./code.repository.js').listConnections>
>[number]
export function serializeCodeRepository(row: ConnectionRow) {
  return {
    object: 'code-repository' as const,
    repositoryId: row.repositoryId,
    githubRepositoryId: row.githubRepositoryId,
    installationId: row.installationId,
    fullName: row.fullName,
    defaultBranch: row.defaultBranch,
    isPrivate: row.isPrivate,
    isArchived: row.isArchived,
    enabled: row.enabled,
    removedAt: nullableFromDbUnixSeconds(row.removedAt),
    installationState: row.installation.state,
  }
}

export function serializeUserLink(row: {
  id: string
  tenantId: string
  userId: string
  githubUserId: string
  githubLogin: string
  createdBy: string
  createdAt: bigint
}) {
  return {
    object: 'github-user-link' as const,
    id: row.id,
    userId: row.userId,
    githubUserId: row.githubUserId,
    githubLogin: row.githubLogin,
    createdBy: row.createdBy,
    createdAt: Number(row.createdAt),
  }
}

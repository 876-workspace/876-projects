import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as comments from '../comments/index.js'
import * as issues from '../issues/index.js'
import { authorizeIssueMutation } from '../issues/issue-authorization.js'
import { countCodeMetric } from '../../platform/code-metrics.js'
import * as tenants from '../tenants/index.js'
import * as time from '../time/index.js'
import * as repository from './development-links.repository.js'
import {
  combineReferences,
  referencesFromBranch,
  referencesFromTitle,
  type DevelopmentReference,
} from './magic-words.js'
import {
  canCreateIssueFromPullRequest,
  canRunSmartCommit,
  resolveLinkedUserAccess,
} from './smart-commit-access.js'
import type { SmartCommitCommand } from './smart-commits.js'

export type GitHubDevelopmentObject = {
  kind: 'branch' | 'pull-request' | 'commit'
  url: string
  externalId: string
  label: string
  state?: 'open' | 'merged' | 'closed'
  branch?: string
  title?: string
  /** Body and commit references parsed at receipt; raw text is never queued. */
  references?: readonly DevelopmentReference[]
  draft?: boolean
  /** Code domain PR row this link reads provider state from. */
  codePullRequestId?: string
  /** Fired once, when this call first creates the link. */
  triggerOnCreate?:
    'development.branch.created' | 'development.commit.default-branch'
  deliveryId?: string
  /** Branch created by 876 itself; recorded as the generated-branch source. */
  generated?: boolean
  /** The Projects user who caused the event (branch creation), for assignment. */
  actorUserId?: string
}

/** References for one object: branches and titles are parsed here, bodies at receipt. */
export function referencesForObject(object: GitHubDevelopmentObject) {
  const supplied = object.references ?? []
  if (object.kind === 'commit') return combineReferences(supplied)
  if (object.kind === 'branch')
    return combineReferences(
      referencesFromBranch(
        object.branch,
        object.generated ? 'generated-branch' : 'branch'
      )
    )
  return combineReferences([
    ...referencesFromBranch(object.branch),
    ...referencesFromTitle(object.title),
    ...supplied,
  ])
}

/** Process only objects from a verified repository connection, never issue-read traffic. */
export async function linkGitHubDevelopmentObject(
  connection: { tenantId: string; repositoryId: string; fullName: string },
  object: GitHubDevelopmentObject
): Promise<number> {
  const prefix = `https://github.com/${connection.fullName}/`
  if (!object.url.startsWith(prefix)) return 0
  const references = referencesForObject(object)
  if (references.length === 0) return 0
  const organizationId = await tenants.resolveOrganizationId(
    connection.tenantId
  )
  if (!organizationId) return 0
  const matches = await repository.resolveIssuesByIdentifiers(
    connection.tenantId,
    references.map((reference) => reference.identifier)
  )
  const resolved = references.flatMap((reference) => {
    const issue = matches.get(reference.identifier)
    return issue ? [{ reference, issue }] : []
  })
  if (resolved.length < references.length)
    countCodeMetric('reference.unresolved', {
      tenantId: connection.tenantId,
      count: references.length - resolved.length,
    })
  const suppressed = await repository.listSuppressedWorkItems(
    connection.tenantId,
    object.kind,
    object.externalId,
    resolved.map(({ issue }) => issue.id)
  )
  let linked = 0
  for (const { reference, issue } of resolved) {
    if (reference.tier === 'skip') {
      await repository.deleteAutomaticLink(
        connection.tenantId,
        issue.id,
        object.kind,
        object.externalId
      )
      continue
    }
    if (suppressed.has(issue.id)) continue
    const now = toDbUnixSeconds(nowUnixSeconds())
    const buildEvent = (link: { id: string }) => ({
      trigger: object.triggerOnCreate!,
      payload: {
        issueId: issue.id,
        projectId: issue.projectId,
        teamId: issue.teamId,
        repositoryId: connection.repositoryId,
        developmentLinkId: link.id,
        url: object.url,
        tier: reference.tier,
        sourceBranch: object.branch ?? null,
        deliveryId: object.deliveryId ?? null,
        actorUserId: object.actorUserId ?? null,
      },
    })
    await repository.upsertGitHub(
      {
        id: generateId('developmentLink'),
        tenantId: connection.tenantId,
        workItemId: issue.id,
        kind: object.kind,
        url: object.url,
        externalId: object.externalId,
        label: object.label,
        state: object.state ?? null,
        runId: null,
        executionId: null,
        repositoryId: connection.repositoryId,
        ...(object.codePullRequestId
          ? { codePullRequestId: object.codePullRequestId }
          : {}),
        tier: reference.tier,
        referenceSource: reference.source,
        metadata: {
          source: 'github-webhook',
          ...(object.draft !== undefined ? { draft: object.draft } : {}),
        },
        createdAt: now,
        updatedAt: now,
      },
      organizationId,
      object.triggerOnCreate === 'development.commit.default-branch'
        ? { onFirst: { key: 'defaultBranchSeen', event: buildEvent } }
        : {
            onCreate: (link) =>
              object.triggerOnCreate ? buildEvent(link) : undefined,
          }
    )
    linked++
  }
  return linked
}

/** Link-writer entry points for the Code domain; this module stays the only link writer. */
export function attachCodePullRequestToLinks(
  connection: { tenantId: string; repositoryId: string },
  url: string,
  codePullRequestId: string
) {
  return repository.attachCodePullRequest(
    connection.tenantId,
    connection.repositoryId,
    url,
    codePullRequestId
  )
}

export function rewriteGitHubLinkUrls(
  connection: { tenantId: string; repositoryId: string },
  fromFullName: string,
  toFullName: string
) {
  if (fromFullName === toFullName) return Promise.resolve(0)
  return repository.rewriteRepositoryUrls(
    connection.tenantId,
    connection.repositoryId,
    `https://github.com/${fromFullName}/`,
    `https://github.com/${toFullName}/`
  )
}

export function listIssueCodePullRequestIds(
  tenantId: string,
  workItemId: string
) {
  return repository.listCodePullRequestIds(tenantId, workItemId)
}

export type PullRequestTrigger =
  | 'development.pull-request.drafted'
  | 'development.pull-request.opened'
  | 'development.pull-request.ready'
  | 'development.pull-request.review-requested'
  | 'development.pull-request.approved'
  | 'development.pull-request.changes-requested'
  | 'development.pull-request.ready-for-merge'
  | 'development.pull-request.checks-passed'
  | 'development.pull-request.checks-failed'
  | 'development.pull-request.merged'
  | 'development.pull-request.closed'

/**
 * Appends one outbox event per linked Issue and trigger. The payload carries
 * only identifiers and branch names, never PR text. Tier gating and the
 * final-PR gate are decided later, against current state.
 */
export async function emitPullRequestTriggers(
  connection: { tenantId: string; repositoryId: string },
  pullRequest: {
    id: string
    number: number
    url: string
    draft: boolean
    baseBranch: string | null
    headBranch: string | null
  },
  triggers: readonly PullRequestTrigger[],
  options: {
    deliveryId?: string
    actor?: { githubUserId?: string | null; userId?: string | null }
  } = {}
) {
  if (triggers.length === 0) return 0
  const organizationId = await tenants.resolveOrganizationId(
    connection.tenantId
  )
  if (!organizationId) return 0
  const links = await repository.listPullRequestIssueLinks(
    connection.tenantId,
    pullRequest.id
  )
  if (triggers.includes('development.pull-request.opened')) {
    const { cascadePhaseIssuePullRequestOpenedSafely } =
      await import('../delivery/delivery.status-cascade.js')
    await cascadePhaseIssuePullRequestOpenedSafely(
      connection.tenantId,
      // A pull request that only relates to an Issue is not that phase's.
      links
        .filter((link) => link.tier !== 'relation')
        .map((link) => link.workItemId)
    )
  }
  const events = links.flatMap((link) =>
    triggers.map((trigger) => ({
      trigger,
      workItemId: link.workItemId,
      payload: {
        organizationId,
        issueId: link.workItemId,
        projectId: link.workItem.projectId,
        teamId: link.workItem.teamId,
        repositoryId: connection.repositoryId,
        developmentLinkId: link.id,
        codePullRequestId: pullRequest.id,
        pullRequestNumber: pullRequest.number,
        url: pullRequest.url,
        tier: link.tier,
        targetBranch: pullRequest.baseBranch,
        sourceBranch: pullRequest.headBranch,
        draft: pullRequest.draft,
        deliveryId: options.deliveryId ?? null,
        actorGithubUserId: options.actor?.githubUserId ?? null,
        actorUserId: options.actor?.userId ?? null,
      },
    }))
  )
  // A retried delivery must not enqueue what its earlier attempt already did.
  const fresh = options.deliveryId
    ? await repository.withoutDeliveredEvents(
        connection.tenantId,
        options.deliveryId,
        events
      )
    : events
  await repository.appendDevelopmentEvents(connection.tenantId, fresh)
  return fresh.length
}

/** The "branch copied" signal: one event per click, so a rule can start the Issue. */
export async function emitBranchCopied(
  tenantId: string,
  issue: {
    id: string
    projectId: string | null
    teamId: string | null
    branchName: string
  },
  actorUserId: string,
  deliveryId: string
) {
  const organizationId = await tenants.resolveOrganizationId(tenantId)
  if (!organizationId) return
  await repository.appendDevelopmentEvents(tenantId, [
    {
      trigger: 'development.branch.copied',
      workItemId: issue.id,
      payload: {
        organizationId,
        issueId: issue.id,
        projectId: issue.projectId,
        teamId: issue.teamId,
        // A copied branch is the user's own intent, so it counts as a closing link.
        tier: 'closing',
        sourceBranch: issue.branchName,
        deliveryId,
        actorUserId,
      },
    },
  ])
}

/**
 * Links or updates a `kind: 'deployment'` development link on Issues linked to
 * pull requests whose head SHA (or merge commit SHA) matches the deployment SHA.
 * Replay and order safe via `observedAt` comparison.
 */
export async function linkDeploymentToPullRequestIssues(
  connection: { tenantId: string; repositoryId: string; fullName: string },
  deployment: {
    deploymentId: string
    sha: string
    environment: string
    state: string
    provider: string | null
    url: string | null
    updatedAt: number | null
    /** Validated https URL for non-preview hosts; `url` is preview-only. */
    linkUrl?: string | null
  }
): Promise<number> {
  const nowSec = nowUnixSeconds()
  return repository.upsertDeploymentLinksForSha({
    idFactory: () => generateId('developmentLink'),
    tenantId: connection.tenantId,
    repositoryId: connection.repositoryId,
    fullName: connection.fullName,
    deploymentId: deployment.deploymentId,
    sha: deployment.sha,
    environment: deployment.environment,
    state: deployment.state,
    provider: deployment.provider,
    url: deployment.url ?? deployment.linkUrl ?? null,
    // A missing provider timestamp is never replaced by now: a replay of an old
    // status would otherwise look newer than data already recorded.
    observedAt: deployment.updatedAt,
    now: toDbUnixSeconds(nowSec),
  })
}

/**
 * Executes smart commit commands (`#comment`, `#time`, `#done`) on default-branch pushes.
 * - Opt-in per Project (`GitHubProjectConfig.smartCommitsEnabled`), and only
 *   from a repository attached to the Issue's Project.
 * - Resolves the author from the commit's own author data through
 *   `GitHubUserLink`, and only when that user is also the verified pusher.
 * - Acts with the linked user's real Core permissions and Team visibility.
 * - Deduplicates per `(tenantId, commitSha, issueId, command#ordinal)`; a claim
 *   is released when its action fails so a retry can run it again.
 */
export async function executeSmartCommitsForPush(
  connection: { tenantId: string; repositoryId: string; fullName: string },
  commit: {
    id: string
    authorGithubUserId?: string | null
    authorGithubLogin?: string | null
    pusherGithubUserId?: string | null
    smartCommands?: readonly SmartCommitCommand[]
  }
): Promise<number> {
  const commands = commit.smartCommands ?? []
  if (commands.length === 0) return 0

  const author = await resolveCommitAuthor(connection.tenantId, commit)
  if (!author) return 0
  const userId = author.userId

  const organizationId = await tenants.resolveOrganizationId(
    connection.tenantId
  )
  if (!organizationId) return 0

  const access = await resolveLinkedUserAccess(
    organizationId,
    connection.tenantId,
    userId
  )
  if (!access) return 0

  const identifiers = [...new Set(commands.map((c) => c.issueIdentifier))]
  const matchedIssues = await repository.resolveIssuesByIdentifiers(
    connection.tenantId,
    identifiers
  )
  const actor = { type: 'user' as const, id: userId }

  let executed = 0
  for (const [ordinal, cmd] of commands.entries()) {
    const issue = matchedIssues.get(cmd.issueIdentifier)
    if (!issue || !issue.projectId) continue

    const config = await repository.getProjectGitHubConfig(
      connection.tenantId,
      issue.projectId
    )
    if (!config?.smartCommitsEnabled) continue
    if (
      !(await repository.isRepositoryInProject(
        connection.tenantId,
        issue.projectId,
        connection.repositoryId
      ))
    )
      continue
    if (!(await canRunSmartCommit(access, cmd.action, issue))) continue
    if (cmd.action === 'done') {
      const authError = await authorizeIssueMutation({
        organizationId,
        actor,
        permissions: access.permissions,
        action: 'edit',
      })
      if (authError) continue
    }

    // The ordinal keeps two #time or #comment commands in one commit distinct.
    const claim = {
      tenantId: connection.tenantId,
      commitSha: commit.id,
      issueId: issue.id,
      command: `${cmd.action}:${ordinal}`,
    }
    const claimed = await repository.claimSmartCommitExecution({
      id: generateId('smartCommitExecution'),
      ...claim,
      createdAt: toDbUnixSeconds(nowUnixSeconds()),
    })
    if (!claimed) continue

    let failed = false
    try {
      if (cmd.action === 'comment') {
        const result = await comments.create(
          organizationId,
          issue.id,
          { authorUserId: userId, body: cmd.text },
          actor
        )
        failed = Boolean(result.error)
      } else if (cmd.action === 'time') {
        const endedAt = nowUnixSeconds()
        const startedAt = Math.max(0, endedAt - cmd.minutes * 60)
        const result = await time.createTimeEntry(organizationId, {
          projectId: issue.projectId,
          issueId: issue.id,
          userId,
          startedAt,
          endedAt,
          durationMinutes: cmd.minutes,
          note: `Logged via commit ${commit.id.slice(0, 7)}`,
        })
        failed = Boolean(result.error)
      } else {
        const result = await issues.update(
          organizationId,
          issue.id,
          { status: 'done', actorUserId: userId, actor },
          { organizationId, actor, permissions: access.permissions }
        )
        failed = Boolean(result.error)
      }
    } catch (error) {
      await repository.releaseSmartCommitExecution(claim)
      throw error
    }
    if (failed) {
      await repository.releaseSmartCommitExecution(claim)
      continue
    }
    executed++
  }

  return executed
}

/**
 * The linked user a commit's own author data points to. The pusher is never a
 * fallback, and the author must also be the verified pusher: author name and
 * email are free text in git, so author data alone cannot name a user.
 */
async function resolveCommitAuthor(
  tenantId: string,
  commit: {
    authorGithubUserId?: string | null
    authorGithubLogin?: string | null
    pusherGithubUserId?: string | null
  }
): Promise<{ userId: string; githubUserId: string } | null> {
  if (!commit.pusherGithubUserId) return null
  if (commit.authorGithubUserId) {
    if (commit.authorGithubUserId !== commit.pusherGithubUserId) return null
    const userId = await repository.findAuthorUserIdByGitHubId(
      tenantId,
      commit.authorGithubUserId
    )
    return userId ? { userId, githubUserId: commit.authorGithubUserId } : null
  }
  if (!commit.authorGithubLogin) return null
  const link = await repository.findAuthorLinkByGitHubLogin(
    tenantId,
    commit.authorGithubLogin
  )
  if (!link || link.githubUserId !== commit.pusherGithubUserId) return null
  return link
}

export function sanitizePullRequestTitleForIssue(
  title: string | null | undefined,
  prNumber: number
): string {
  const cleaned = (title ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\b[A-Za-z0-9_-]+-NEW\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
  return cleaned || `PR #${prNumber}`
}

/** A claim with no Issue after this long belonged to a crashed attempt. */
const TEAM_NEW_CLAIM_LEASE_SECONDS = 10 * 60

/**
 * Handles `{TEAM}-NEW` tokens in PR body: when enabled on the Project's GitHub
 * config (`teamNewEnabled`), creates one Issue from the sanitized PR title and
 * links the PR as `closing` (`referenceSource: 'team-new'`).
 * - Only PRs authored by a linked, permitted user; outside contributors cannot
 *   create Issues.
 * - One Issue per (tenant, repository, PR number), however many keys appear:
 *   the first key that resolves to an enabled Project wins. The unique claim is
 *   taken before the Issue exists, so concurrent deliveries cannot both create.
 */
export async function processTeamNewForPullRequest(
  connection: { tenantId: string; repositoryId: string; fullName: string },
  pullRequest: {
    number: number
    url: string
    title?: string | null
    state?: 'open' | 'closed' | 'merged'
    draft?: boolean
    codePullRequestId?: string
    teamNewKeys?: readonly string[]
    authorGithubUserId?: string | null
  }
): Promise<number> {
  const keys = pullRequest.teamNewKeys ?? []
  if (keys.length === 0) return 0
  const prefix = `https://github.com/${connection.fullName}/`
  if (!pullRequest.url.startsWith(prefix)) return 0
  if (!pullRequest.authorGithubUserId) return 0

  const organizationId = await tenants.resolveOrganizationId(
    connection.tenantId
  )
  if (!organizationId) return 0

  const authorUserId = await repository.findAuthorUserIdByGitHubId(
    connection.tenantId,
    pullRequest.authorGithubUserId
  )
  if (!authorUserId) return 0
  const access = await resolveLinkedUserAccess(
    organizationId,
    connection.tenantId,
    authorUserId
  )
  if (!access) return 0

  let target: { projectId: string; teamId: string | null } | null = null
  for (const rawKey of keys) {
    const scope = await repository.resolveTeamNewScope(
      connection.tenantId,
      rawKey
    )
    if (!scope) continue
    const config = await repository.getProjectGitHubConfig(
      connection.tenantId,
      scope.projectId
    )
    if (!config?.teamNewEnabled) continue
    // Same gates as a smart commit: the repository must belong to the
    // Project, and the author must be allowed to create in its Team.
    if (
      !(await repository.isRepositoryInProject(
        connection.tenantId,
        scope.projectId,
        connection.repositoryId
      ))
    )
      continue
    if (!(await canCreateIssueFromPullRequest(access, scope))) continue
    target = scope
    break
  }
  if (!target) return 0

  const nowSec = nowUnixSeconds()
  const claim = await repository.claimTeamNewPullRequest({
    id: generateId('teamNewClaim'),
    tenantId: connection.tenantId,
    repositoryId: connection.repositoryId,
    pullRequestNumber: pullRequest.number,
    now: toDbUnixSeconds(nowSec),
    staleBefore: toDbUnixSeconds(nowSec - TEAM_NEW_CLAIM_LEASE_SECONDS),
  })
  if (claim.status === 'busy') return 0

  let issueId = claim.status === 'existing' ? claim.issueId : null
  let createdNow = false
  try {
    if (!issueId) {
      const created = await issues.create(
        organizationId,
        {
          title: sanitizePullRequestTitleForIssue(
            pullRequest.title,
            pullRequest.number
          ),
          projectId: target.projectId,
          ...(target.teamId ? { teamId: target.teamId } : {}),
        },
        {
          organizationId,
          actor: { type: 'system', id: 'integration:github' },
          createSource: 'integration',
        }
      )
      if (!created.data) {
        await repository.releaseTeamNewClaim(connection, pullRequest.number)
        return 0
      }
      issueId = created.data.id
      createdNow = true
      await repository.recordTeamNewIssue(
        connection,
        pullRequest.number,
        issueId
      )
    }

    const now = toDbUnixSeconds(nowUnixSeconds())
    await repository.upsertGitHub(
      {
        id: generateId('developmentLink'),
        tenantId: connection.tenantId,
        workItemId: issueId,
        kind: 'pull-request',
        url: pullRequest.url,
        externalId: String(pullRequest.number),
        label: pullRequest.title ?? `PR #${pullRequest.number}`,
        state: pullRequest.state ?? 'open',
        runId: null,
        executionId: null,
        repositoryId: connection.repositoryId,
        ...(pullRequest.codePullRequestId
          ? { codePullRequestId: pullRequest.codePullRequestId }
          : {}),
        tier: 'closing',
        referenceSource: 'team-new',
        metadata: {
          source: 'github-webhook',
          ...(pullRequest.draft !== undefined
            ? { draft: pullRequest.draft }
            : {}),
        },
        createdAt: now,
        updatedAt: now,
      },
      organizationId
    )
  } catch (error) {
    // Before an Issue exists the claim is released so a retry can create it;
    // afterwards it stays, and the retry only re-links.
    if (!issueId)
      await repository.releaseTeamNewClaim(connection, pullRequest.number)
    throw error
  }
  return createdNow ? 1 : 0
}

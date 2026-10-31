import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as comments from '../comments/index.js'
import * as issues from '../issues/index.js'
import { authorizeIssueMutation } from '../issues/issue-authorization.js'
import * as tenants from '../tenants/index.js'
import * as time from '../time/index.js'
import * as repository from './development-links.repository.js'
import {
  combineReferences,
  referencesFromBranch,
  referencesFromTitle,
  type DevelopmentReference,
} from './magic-words.js'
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
      {
        onCreate: (link) =>
          object.triggerOnCreate
            ? {
                trigger: object.triggerOnCreate,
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
              }
            : undefined,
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
  await repository.appendDevelopmentEvents(connection.tenantId, events)
  return events.length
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
    url: deployment.url,
    observedAt: deployment.updatedAt ?? nowSec,
    now: toDbUnixSeconds(nowSec),
  })
}

/**
 * Executes smart commit commands (`#comment`, `#time`, `#done`) on default-branch pushes.
 * - Opt-in per Project (`GitHubProjectConfig.smartCommitsEnabled`).
 * - Resolves author via `GitHubUserLink`; ignores unlinked authors.
 * - Verifies workspace/issue permission in `connection.tenantId`.
 * - Deduplicates per `(tenantId, commitSha, issueId, command)`.
 */
export async function executeSmartCommitsForPush(
  connection: { tenantId: string; repositoryId: string; fullName: string },
  commit: {
    id: string
    authorGithubUserId?: string | null
    smartCommands?: readonly SmartCommitCommand[]
  }
): Promise<number> {
  const commands = commit.smartCommands ?? []
  if (commands.length === 0) return 0
  if (!commit.authorGithubUserId) return 0

  const userId = await repository.findAuthorUserIdByGitHubId(
    connection.tenantId,
    commit.authorGithubUserId
  )
  if (!userId) return 0

  const organizationId = await tenants.resolveOrganizationId(
    connection.tenantId
  )
  if (!organizationId) return 0

  const authError = await authorizeIssueMutation({
    organizationId,
    actor: { type: 'user', id: userId },
    action: 'edit',
  })
  if (authError) return 0

  const identifiers = [...new Set(commands.map((c) => c.issueIdentifier))]
  const matchedIssues = await repository.resolveIssuesByIdentifiers(
    connection.tenantId,
    identifiers
  )

  let executed = 0
  for (const cmd of commands) {
    const issue = matchedIssues.get(cmd.issueIdentifier)
    if (!issue || !issue.projectId) continue

    const config = await repository.getProjectGitHubConfig(
      connection.tenantId,
      issue.projectId
    )
    if (!config?.smartCommitsEnabled) continue

    const claimed = await repository.claimSmartCommitExecution({
      id: generateId('smartCommitExecution'),
      tenantId: connection.tenantId,
      commitSha: commit.id,
      issueId: issue.id,
      command: cmd.action,
      createdAt: toDbUnixSeconds(nowUnixSeconds()),
    })
    if (!claimed) continue

    if (cmd.action === 'comment') {
      await comments.create(
        organizationId,
        issue.id,
        { authorUserId: userId, body: cmd.text },
        { type: 'user', id: userId }
      )
      executed++
    } else if (cmd.action === 'time') {
      const endedAt = nowUnixSeconds()
      const startedAt = Math.max(0, endedAt - cmd.minutes * 60)
      await time.createTimeEntry(organizationId, {
        projectId: issue.projectId,
        issueId: issue.id,
        userId,
        startedAt,
        endedAt,
        durationMinutes: cmd.minutes,
        note: `Logged via commit ${commit.id.slice(0, 7)}`,
      })
      executed++
    } else if (cmd.action === 'done') {
      await issues.update(
        organizationId,
        issue.id,
        {
          status: 'done',
          actorUserId: userId,
          actor: { type: 'user', id: userId },
        },
        {
          organizationId,
          actor: { type: 'user', id: userId },
        }
      )
      executed++
    }
  }

  return executed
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

/**
 * Handles `{TEAM}-NEW` tokens in PR body: when enabled on the Project's GitHub
 * config (`teamNewEnabled`), creates an Issue from the sanitized PR title and
 * links the PR as `closing` (`referenceSource: 'team-new'`). Idempotent per PR.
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
  }
): Promise<number> {
  const keys = pullRequest.teamNewKeys ?? []
  if (keys.length === 0) return 0
  const prefix = `https://github.com/${connection.fullName}/`
  if (!pullRequest.url.startsWith(prefix)) return 0

  const organizationId = await tenants.resolveOrganizationId(
    connection.tenantId
  )
  if (!organizationId) return 0

  const externalId = String(pullRequest.number)
  let createdCount = 0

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

    const alreadyLinked = await repository.hasTeamNewPullRequestLink({
      tenantId: connection.tenantId,
      repositoryId: connection.repositoryId,
      externalId,
      projectId: scope.projectId,
      teamId: scope.teamId,
    })
    if (alreadyLinked) continue

    const issueTitle = sanitizePullRequestTitleForIssue(
      pullRequest.title,
      pullRequest.number
    )
    const created = await issues.create(
      organizationId,
      {
        title: issueTitle,
        projectId: scope.projectId,
        ...(scope.teamId ? { teamId: scope.teamId } : {}),
      },
      {
        organizationId,
        actor: { type: 'system', id: 'integration:github' },
      }
    )
    if (!created.data) continue

    const now = toDbUnixSeconds(nowUnixSeconds())
    await repository.upsertGitHub(
      {
        id: generateId('developmentLink'),
        tenantId: connection.tenantId,
        workItemId: created.data.id,
        kind: 'pull-request',
        url: pullRequest.url,
        externalId,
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
    createdCount++
  }

  return createdCount
}

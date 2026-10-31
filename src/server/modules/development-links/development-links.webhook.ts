import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { countCodeMetric } from '../../platform/code-metrics.js'
import * as tenants from '../tenants/index.js'
import * as repository from './development-links.repository.js'
import {
  combineReferences,
  referencesFromBranch,
  referencesFromTitle,
  type DevelopmentReference,
} from './magic-words.js'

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

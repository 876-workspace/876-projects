import { randomUUID } from 'node:crypto'
import { getError, isProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { getLogger } from '../../platform/logger.js'
import { isConnectionActive } from '../../providers/github/connection-state.js'
import { GitHubProviderError } from '../../providers/github/github-issues.js'
import { createGitHubCodeProvider } from '../../providers/github/github-pull-requests.js'
import {
  emitBranchCopied,
  linkGitHubDevelopmentObject,
  listExclusivelyLinkedOpenPullRequests,
} from '../development-links/index.js'
import * as issues from '../issues/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './code.repository.js'

const log = getLogger('github-provider-actions')

/**
 * Outcome of an optional provider write. Missing GitHub permission and a
 * removed installation are final answers, never retried: the rule stays on and
 * the outcome is audited so an admin can see why nothing was posted.
 */
export type ProviderOutcome =
  | { status: 'done'; detail?: string }
  | { status: 'skipped'; reason: string }
  | { status: 'permission-denied' }
  | { status: 'integration-removed' }

function toOutcome(error: unknown): ProviderOutcome {
  if (error instanceof GitHubProviderError) {
    if (error.code === 'projects/github-permission-required')
      return { status: 'permission-denied' }
    if (error.code === 'projects/github-integration-removed')
      return { status: 'integration-removed' }
  }
  throw error
}

const issueUrl = (identifier: string) => {
  const base = process.env.PROJECTS_PUBLIC_URL?.replace(/\/+$/, '')
  return base ? `${base}/issues/${encodeURIComponent(identifier)}` : null
}

/** Hidden marker, so a lost idempotency row is rediscovered instead of duplicated. */
export const linkbackMarker = (issueId: string) =>
  `<!-- 876-linkback:${issueId} -->`

/**
 * Posts the Issue identifier and link on a linked pull request, once per pull
 * request and Issue. Never the title or description. Off unless the project enables it.
 */
export async function postLinkback(input: {
  tenantId: string
  issueId: string
  projectId: string | null
  codePullRequestId: string
}): Promise<ProviderOutcome> {
  if (!input.projectId) return { status: 'skipped', reason: 'no-project' }
  const config = await repository.getProjectGitHubConfig(
    input.tenantId,
    input.projectId
  )
  if (!config?.linkbacksEnabled)
    return { status: 'skipped', reason: 'linkbacks-disabled' }
  if (await repository.findLinkback(input.issueId, input.codePullRequestId))
    return { status: 'skipped', reason: 'already-posted' }
  const pullRequest = await repository.getPullRequestById(
    input.tenantId,
    input.codePullRequestId
  )
  if (!pullRequest) return { status: 'skipped', reason: 'pull-request-missing' }
  const connection = await repository.getConnectionState(
    input.tenantId,
    pullRequest.repositoryId
  )
  if (!connection || !isConnectionActive(connection))
    return { status: 'integration-removed' }
  const organizationId = await tenants.resolveOrganizationId(input.tenantId)
  if (!organizationId) return { status: 'skipped', reason: 'tenant-missing' }
  const issue = await issues.retrieve(organizationId, input.issueId)
  if (issue.error) return { status: 'skipped', reason: 'issue-missing' }
  try {
    const provider = await createGitHubCodeProvider(connection)
    const marker = linkbackMarker(input.issueId)
    let commentId = await provider.findCommentWithMarker(pullRequest.number, marker)
    if (!commentId) {
      const url = issueUrl(issue.data.identifier)
      commentId = await provider.createComment(
        pullRequest.number,
        `${marker}\nLinked to ${issue.data.identifier}${url ? `: ${url}` : ''}`
      )
    }
    await repository.saveLinkback({
      tenantId: input.tenantId,
      workItemId: input.issueId,
      pullRequestId: input.codePullRequestId,
      commentId,
    })
    return { status: 'done' }
  } catch (error) {
    return toOutcome(error)
  }
}

/**
 * When an Issue is canceled, closes open pull requests linked only to it by a
 * closing or non-closing link. Off unless the project enables it. Closing is
 * best effort per pull request; a permission failure stops the batch.
 */
export async function closePullRequestsOnCancel(input: {
  tenantId: string
  issueId: string
  projectId: string | null
}): Promise<ProviderOutcome> {
  if (!input.projectId) return { status: 'skipped', reason: 'no-project' }
  const config = await repository.getProjectGitHubConfig(
    input.tenantId,
    input.projectId
  )
  if (!config?.cancelClosesPullRequests)
    return { status: 'skipped', reason: 'cancel-closes-disabled' }
  const targets = await listExclusivelyLinkedOpenPullRequests(
    input.tenantId,
    input.issueId
  )
  if (targets.length === 0) return { status: 'skipped', reason: 'no-sole-linked-pull-requests' }
  let closed = 0
  for (const target of targets) {
    const connection = await repository.getConnectionState(
      input.tenantId,
      target.repositoryId
    )
    if (!connection || !isConnectionActive(connection))
      return { status: 'integration-removed' }
    try {
      const provider = await createGitHubCodeProvider(connection)
      await provider.closePullRequest(target.number)
      closed++
    } catch (error) {
      const outcome = toOutcome(error)
      log.warn({ tenantId: input.tenantId, issueId: input.issueId, outcome: outcome.status }, 'cancel closes pull request failed')
      return outcome
    }
  }
  return { status: 'done', detail: `${closed} pull request(s) closed` }
}

/** Audits a provider outcome on the Issue so admins can see why a write did not happen. */
export function auditProviderOutcome(
  tenantId: string,
  issueId: string,
  action: 'linkback' | 'cancel_closes_pull_request',
  outcome: ProviderOutcome
) {
  return repository.recordIssueActivity({
    tenantId,
    issueId,
    actor: { type: 'system', id: 'integration:github' },
    eventType: `issue.github_${action}`,
    metadata: {
      status: outcome.status,
      reason: 'reason' in outcome ? outcome.reason : null,
    },
  })
}

/**
 * Creates the branch on GitHub from the default branch, links it as the
 * generated branch and fires the branch-created trigger. Audited.
 */
export async function createIssueBranch(
  organizationId: string,
  issueRef: string,
  actorUserId: string,
  repositoryId?: string
): Promise<ServiceResult<{ object: 'projects.issue-branch'; name: string; base: string; url: string; repositoryId: string }>> {
  try {
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return { data: null, error: getError('projects/tenant-not-found') }
    const issue = await issues.retrieve(organizationId, issueRef)
    if (issue.error) return { data: null, error: issue.error }
    const config = issue.data.projectId
      ? await repository.getProjectGitHubConfig(tenant.id, issue.data.projectId)
      : null
    const targetId = repositoryId ?? config?.primaryRepositoryId
    if (!targetId)
      return { data: null, error: getError('projects/github-repository-selection-required') }
    const connection = await repository.getConnectionState(tenant.id, targetId)
    if (!connection) return { data: null, error: getError('projects/github-repository-not-connected') }
    if (!isConnectionActive(connection))
      return { data: null, error: getError('projects/github-integration-removed') }
    const name = issue.data.branchName
    if (!name) return { data: null, error: getError('projects/internal-error') }
    const provider = await createGitHubCodeProvider(connection)
    const base = provider.repository.defaultBranch
    await provider.createBranch(name, base)
    const url = `https://github.com/${provider.repository.fullName}/tree/${name.split('/').map(encodeURIComponent).join('/')}`
    await linkGitHubDevelopmentObject(
      { tenantId: tenant.id, repositoryId: connection.repositoryId, fullName: provider.repository.fullName },
      {
        kind: 'branch',
        url,
        externalId: name,
        label: name,
        state: 'open',
        branch: name,
        generated: true,
        actorUserId,
        deliveryId: `create-branch-${randomUUID()}`,
        triggerOnCreate: 'development.branch.created',
      }
    )
    await repository.recordIssueActivity({
      tenantId: tenant.id,
      issueId: issue.data.id,
      actor: { type: 'user', id: actorUserId },
      eventType: 'issue.branch_created',
      metadata: { branch: name, base, repositoryId: connection.repositoryId },
    })
    return {
      data: { object: 'projects.issue-branch', name, base, url, repositoryId: connection.repositoryId },
      error: null,
    }
  } catch (error) {
    if (error instanceof GitHubProviderError)
      return { data: null, error: getError(error.code) }
    if (isProjectsError(error)) return { data: null, error }
    throw error
  }
}

/** Records that someone copied the branch name, so a rule can start the Issue. */
export async function recordBranchCopied(
  organizationId: string,
  issueRef: string,
  actorUserId: string
): Promise<ServiceResult<{ object: 'projects.issue-branch-copied'; name: string }>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return { data: null, error: getError('projects/tenant-not-found') }
  const issue = await issues.retrieve(organizationId, issueRef)
  if (issue.error) return { data: null, error: issue.error }
  const name = issue.data.branchName
  if (!name) return { data: null, error: getError('projects/internal-error') }
  await emitBranchCopied(
    tenant.id,
    {
      id: issue.data.id,
      projectId: issue.data.projectId,
      teamId: issue.data.teamId ?? null,
      branchName: name,
    },
    actorUserId,
    `branch-copied-${randomUUID()}`
  )
  return { data: { object: 'projects.issue-branch-copied', name }, error: null }
}

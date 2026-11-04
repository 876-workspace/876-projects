import { getError, isProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { isConnectionActive } from '../../providers/github/connection-state.js'
import {
  createGitHubCodeProvider,
  type MergeMethod,
} from '../../providers/github/github-pull-requests.js'
import { GitHubProviderError } from '../../providers/github/github-issues.js'
import { listIssueCodePullRequestIds } from '../development-links/index.js'
import * as issues from '../issues/index.js'
import * as tenants from '../tenants/index.js'
import { scheduleReconcile } from './code.reconcile-schedule.js'
import * as repository from './code.repository.js'
import { readinessOf, summarizePullRequest } from './code.summary.js'
import * as service from './code.service.js'
import { serializeCodePullRequest } from './code.serializers.js'
import {
  combineVerification,
  listLinkedIssueIds,
  loadVerificationStates,
} from './code.verification.js'

async function guarded<T>(
  operation: () => Promise<T | ReturnType<typeof getError>>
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

/**
 * Issue PR list. One query for the rows and three for verification, however
 * many pull requests are linked. Stale rows are returned immediately and a
 * bounded background reconcile refreshes them.
 */
export function listIssuePullRequestSummaries(
  organizationId: string,
  issueRef: string
) {
  return guarded(async () => {
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return getError('projects/tenant-not-found')
    const issue = await issues.retrieve(organizationId, issueRef)
    if (issue.error) return issue.error
    const ids = await listIssueCodePullRequestIds(tenant.id, issue.data.id)
    if (ids.length === 0) return []
    const rows = await repository.listPullRequestsByIds(tenant.id, ids)
    const verification =
      (await loadVerificationStates(tenant.id, [issue.data.id])).get(
        issue.data.id
      ) ?? 'not_required'
    const mergeEnabled = await repository.listMergeEnabledRepositoryIds(
      tenant.id,
      [...new Set(rows.map((row) => row.repositoryId))]
    )
    const now = Math.floor(Date.now() / 1000)
    return rows.map((row) => {
      const summary = summarizePullRequest(
        row,
        verification,
        now,
        mergeEnabled.has(row.repositoryId)
      )
      if (summary.stale)
        scheduleReconcile(
          `${tenant.id}:${row.repositoryId}:${row.number}`,
          () =>
            service.reconcilePullRequest(
              organizationId,
              row.repositoryId,
              row.number
            )
        )
      return summary
    })
  })
}

/** Live from GitHub, names and counts only, never stored. */
export function listPullRequestFiles(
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
    const row = await repository.getPullRequestDetail(
      tenant.id,
      repositoryId,
      number
    )
    if (!row) return getError('projects/github-pull-request-not-found')
    const provider = await createGitHubCodeProvider(connection)
    const result = await provider.listChangedFiles(number, row.changedFiles)
    return {
      object: 'pull-request-files' as const,
      pullRequestNumber: number,
      files: result.files,
      truncated: result.truncated,
      limit: 300,
    }
  })
}

export type MergeInput = {
  actorUserId: string | null
  expectedHeadSha: string
  method?: MergeMethod
}

/**
 * Merge from Projects. Server order: setting on, actor linked to GitHub,
 * GitHub write permission for that login now, reconcile, readiness recomputed
 * here (never from the client), head compared, then GitHub's `sha` guard.
 */
export function mergePullRequest(
  organizationId: string,
  repositoryId: string,
  number: number,
  input: MergeInput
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
    if (!(await repository.findMergeEnabledConfig(tenant.id, repositoryId)))
      return getError('projects/github-merge-disabled')
    if (!input.actorUserId)
      return getError('projects/github-user-link-required')
    const link = await repository.findUserLinkByUserId(
      tenant.id,
      input.actorUserId
    )
    if (!link) return getError('projects/github-user-link-required')
    const provider = await createGitHubCodeProvider(connection)
    if (!(await provider.hasWriteAccess(link.githubLogin)))
      return getError('projects/github-write-permission-required')

    const reconciled = await service.reconcilePullRequest(
      organizationId,
      repositoryId,
      number
    )
    if (reconciled.error) return reconciled.error
    const row = await repository.getPullRequestDetail(
      tenant.id,
      repositoryId,
      number
    )
    if (!row) return getError('projects/github-pull-request-not-found')
    const audit = (
      eventType:
        'code.pull_request.merged' | 'code.pull_request.merge_rejected',
      extra: Record<string, string | number | boolean | null>
    ) =>
      repository.recordMergeAudit({
        tenantId: tenant.id,
        actorUserId: input.actorUserId as string,
        pullRequestId: row.id,
        eventType,
        metadata: {
          repositoryId,
          number,
          githubLogin: link.githubLogin,
          expectedHeadSha: input.expectedHeadSha,
          headSha: row.headSha,
          ...extra,
        },
      })

    if (row.state === 'merged')
      return {
        merged: true as const,
        alreadyMerged: true,
        pullRequest: summarizePullRequest(row, 'not_required', undefined, true),
      }

    const linked = await listLinkedIssueIds(tenant.id, row.id)
    const states = await loadVerificationStates(tenant.id, linked)
    const verification = combineVerification([...states.values()])
    const readiness = readinessOf(serializeCodePullRequest(row), verification)
    if (readiness.state !== 'ready') {
      await audit('code.pull_request.merge_rejected', {
        reason: 'blocked',
        blockers: readiness.blockers.map((b) => b.code).join(','),
      })
      return getError('projects/github-merge-blocked', {
        description: readiness.blockers.map((b) => b.message).join(' '),
        details: { blockers: readiness.blockers },
      })
    }
    if (row.headSha !== input.expectedHeadSha) {
      await audit('code.pull_request.merge_rejected', {
        reason: 'head-changed',
      })
      return getError('projects/github-merge-head-changed')
    }
    let mergeCommitSha: string | null
    try {
      ;({ mergeCommitSha } = await provider.merge(
        number,
        row.headSha,
        input.method ?? 'merge'
      ))
    } catch (error) {
      if (error instanceof GitHubProviderError)
        await audit('code.pull_request.merge_rejected', { reason: error.code })
      throw error
    }
    await audit('code.pull_request.merged', {
      method: input.method ?? 'merge',
      mergeCommitSha,
    })
    // Record the merged state the same way webhooks do.
    await service.reconcilePullRequest(organizationId, repositoryId, number)
    const after =
      (await repository.getPullRequestDetail(
        tenant.id,
        repositoryId,
        number
      )) ?? row
    return {
      merged: true as const,
      alreadyMerged: false,
      pullRequest: summarizePullRequest(after, verification, undefined, true),
    }
  })
}

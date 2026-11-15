import { getLogger } from '../../platform/logger.js'
import { createGitHubIssueProvider } from '../../providers/github/github-issues.js'
import * as delivery from '../delivery/index.js'
import { reconcileSignedMerge } from '../development-links/index.js'
import * as docs from '../docs/index.js'
import * as tenants from '../tenants/index.js'

const log = getLogger('github-webhooks')

type SignedMergeConnection = {
  tenantId: string
  repositoryId: string
  installationId: string
  githubRepositoryId: string
  fullName: string
}

/**
 * M18 automatic post-merge reconciliation. Runs without an active AI when
 * a signed merged-PR receipt is processed: link state first (existing
 * semantics preserved), then the canonical Docs post-merge workflow once
 * per explicitly linked Run, using change paths resolved from the live
 * GitHub PR file list rather than only agent-declared paths. Never accepts
 * or completes Runs; publication stays state-guarded inside the Docs
 * domain, so retries are safe. Any throw keeps the receipt retryable via
 * the webhook queue instead of silently succeeding.
 */
export async function reconcileDocsForSignedMerge(
  connection: SignedMergeConnection,
  payload: unknown
) {
  const merge = await reconcileSignedMerge(
    connection.tenantId,
    connection.repositoryId,
    connection.fullName,
    payload
  )
  if (merge.runIds.length === 0) return false
  let generatedPending = false
  const provider = await createGitHubIssueProvider(connection)
  const files = await provider.listPullRequestFiles(
    merge.event.pull_request.number
  )
  const observedPaths = files.map((file) => {
    const previousPath =
      file.oldPath ?? (file as { previousPath?: string }).previousPath
    const status: 'added' | 'modified' | 'removed' | 'renamed' =
      file.status === 'deleted' || (file.status as string) === 'removed'
        ? 'removed'
        : file.status === 'renamed' || file.status === 'renamed-edited'
          ? 'renamed'
          : file.status === 'added'
            ? 'added'
            : 'modified'
    return {
      path: file.path,
      status,
      ...(previousPath ? { previousPath } : {}),
    }
  })
  const organizationId = await tenants.resolveOrganizationId(
    connection.tenantId
  )
  if (!organizationId)
    throw new Error('Signed merge tenant has no organization')
  const pullRequestUrl = `https://github.com/${connection.fullName}/pull/${merge.event.pull_request.number}`
  for (const runId of merge.runIds) {
    const run = await delivery.resolveRun(connection.tenantId, runId)
    if (run.error !== null) {
      log.warn({
        msg: 'Skipping post-merge Docs reconciliation for a missing Run',
        tenantId: connection.tenantId,
        runId,
        code: run.error.code,
      })
      continue
    }
    // Prefer the signed base revision; fall back to the Run's stored base.
    // With neither, skip the Run rather than fabricating evidence.
    const baseRevision =
      merge.event.pull_request.base?.sha ?? run.data.baseRevision ?? null
    if (!baseRevision) {
      log.warn({
        msg: 'Skipping post-merge Docs reconciliation without a base revision',
        tenantId: connection.tenantId,
        runId,
      })
      continue
    }
    const reconciled = await docs.reconcilePostMerge(
      organizationId,
      run.data.projectId,
      {
        runId: run.data.id,
        baseRevision,
        mergeRevision: merge.event.pull_request.merge_commit_sha,
        pullRequestUrl,
        repositoryId: connection.repositoryId,
        contracts: [],
      },
      {
        repositoryId: connection.repositoryId,
        changedPaths: observedPaths,
        defaultBranch:
          merge.event.pull_request.base?.ref ===
          provider.repository.defaultBranch,
        ...(merge.event.pull_request.head?.sha
          ? { headRevision: merge.event.pull_request.head.sha }
          : {}),
      }
    )
    if (reconciled.error !== null) {
      if (reconciled.error.code === 'projects/run-not-found') {
        log.warn({
          msg: 'Skipping post-merge Docs reconciliation for a missing Run',
          tenantId: connection.tenantId,
          runId,
        })
        continue
      }
      throw new Error(
        `Post-merge Docs reconciliation failed: ${reconciled.error.code}`
      )
    }
    if (reconciled.data.pendingGeneratedSections.length > 0)
      generatedPending = true
  }
  return generatedPending
}

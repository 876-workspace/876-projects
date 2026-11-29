import { observeGitHubPullRequest } from '../../providers/github/github-issues.js'
import {
  findRunPullRequest,
  listPullRequestRuns,
} from '../development-links/index.js'
import {
  invalidateObservedBranchChanges,
  recordObservedRunChange,
} from '../software/index.js'
import * as repository from './external-work-items.repository.js'
import { pullRequestChangeSchema } from './github-change-set.schemas.js'

async function observeWithDeadline(
  connection: Parameters<typeof observeGitHubPullRequest>[0],
  number: number
) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10000)
  try {
    return await Promise.race([
      observeGitHubPullRequest(connection, number, controller.signal),
      new Promise<never>((_, reject) =>
        controller.signal.addEventListener(
          'abort',
          () => reject(new Error('PR scope refresh timed out')),
          { once: true }
        )
      ),
    ])
  } finally {
    clearTimeout(timeout)
  }
}

export async function refreshLinkedPullRequestChangeSets(
  connection: {
    tenantId: string
    repositoryId: string
    installationId: string
    githubRepositoryId: string
    fullName: string
  },
  payload: unknown
) {
  const event = pullRequestChangeSchema.parse(payload)
  const expectedUrl = `https://github.com/${connection.fullName}/pull/${event.pull_request.number}`
  if (event.pull_request.html_url !== expectedUrl)
    throw new Error('PR scope receipt does not match the connected repository.')
  const runs = await listPullRequestRuns(
    connection.tenantId,
    connection.repositoryId,
    expectedUrl
  )
  if (runs.length > 100)
    throw new Error('PR scope refresh exceeds the 100-Run observation bound.')
  if (!runs.length) return
  const observation = await observeWithDeadline(
    connection,
    event.pull_request.number
  )
  for (const run of runs)
    if (run.runId)
      await recordObservedRunChange(
        connection.tenantId,
        run.runId,
        connection.repositoryId,
        observation
      )
}

/** Invalidate all cached PR scopes mentioning the pushed branch. */
export async function invalidateLinkedPullRequestChangeSetsForBranch(
  connection: {
    tenantId: string
    repositoryId: string
  },
  branch: string
) {
  return invalidateObservedBranchChanges(
    connection.tenantId,
    connection.repositoryId,
    branch
  )
}

/** Cache a trusted PR observation, with a total deadline including credential setup. */
export async function refreshRunChangeSet(
  tenantId: string,
  runId: string,
  repositoryId?: string | null
) {
  const link = await findRunPullRequest(tenantId, runId, repositoryId)
  if (!link?.repositoryId)
    return {
      warning: 'No connected pull request is available for scope refresh.',
    }
  const connection = await repository.getConnection(tenantId, link.repositoryId)
  if (!connection)
    return {
      warning: 'No connected pull request is available for scope refresh.',
    }
  const prefix = `https://github.com/${connection.fullName}/pull/`
  if (!link.url.startsWith(prefix))
    return { warning: 'The linked PR does not match the connected repository.' }
  const number = Number(link.url.slice(prefix.length))
  let observation: Awaited<ReturnType<typeof observeGitHubPullRequest>>
  try {
    observation = await observeWithDeadline(connection, number)
  } catch (error) {
    return {
      warning: `PR scope refresh failed: ${error instanceof Error ? error.message : 'unknown provider error'}. Caller hints supplement cached scope.`,
    }
  }
  await recordObservedRunChange(tenantId, runId, link.repositoryId, observation)
  return { warning: null }
}

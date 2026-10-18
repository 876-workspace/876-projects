import { observeGitHubPullRequest } from '../../providers/github-issues.js'
import { findRunPullRequest } from '../development-links/index.js'
import { recordObservedRunChange } from '../software/index.js'
import * as repository from './external-work-items.repository.js'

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
  const controller = new AbortController()
  let timeout: ReturnType<typeof setTimeout> | undefined
  let observation: Awaited<ReturnType<typeof observeGitHubPullRequest>>
  try {
    observation = await Promise.race([
      observeGitHubPullRequest(connection, number, controller.signal),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          controller.abort()
          reject(new Error('PR scope refresh timed out'))
        }, 10000)
      }),
    ])
  } catch (error) {
    return {
      warning: `PR scope refresh failed: ${error instanceof Error ? error.message : 'unknown provider error'}. Caller hints supplement cached scope.`,
    }
  } finally {
    if (timeout) clearTimeout(timeout)
  }
  await recordObservedRunChange(tenantId, runId, link.repositoryId, observation)
  return { warning: null }
}

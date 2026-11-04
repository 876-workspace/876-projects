import { isProjectsError } from '../../http/errors.js'
import { createGitHubIssueProvider } from '../../providers/github/github-issues.js'
import * as repository from './external-work-items.repository.js'

/**
 * Refreshes linked external issues after a signed issue event. Payload arrival
 * order never owns truth: the current remote issue is fetched and snapshots
 * reject stale timestamps. Provider failures bubble up so the receipt retries.
 */
export async function refreshLinkedIssuesFromWebhook(
  installationId: string,
  githubRepositoryId: string,
  externalId: string
) {
  const links = await repository.findWebhookLinks(
    installationId,
    githubRepositoryId,
    externalId
  )
  for (const link of links) {
    if (!link.repositoryId || link.externalNumber === null) continue
    const connection = await repository.getConnection(
      link.tenantId,
      link.repositoryId
    )
    if (!connection) continue
    const provider = await createGitHubIssueProvider(connection)
    const remote = await provider.getIssue(link.externalNumber)
    const snapshot = await repository.updateSnapshot(
      link.tenantId,
      link.workItemId,
      link.id,
      remote
    )
    if (isProjectsError(snapshot)) {
      if (snapshot.code === 'projects/external-work-item-not-found') continue
      if (snapshot.code === 'projects/github-publication-conflict') {
        await repository.markUnavailable(link.tenantId, link.id)
        continue
      }
      throw new Error(`Unexpected Projects snapshot error: ${snapshot.code}`)
    }
  }
}

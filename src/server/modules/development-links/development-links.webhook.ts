import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as issues from '../issues/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './development-links.repository.js'
import { extractIssueIdentifiers } from './issue-identifiers.js'

export type GitHubDevelopmentObject = {
  kind: 'branch' | 'pull-request' | 'commit'
  url: string
  externalId: string
  label: string
  state?: 'open' | 'merged' | 'closed'
  branch?: string
  title?: string
  /** Issue identifiers extracted from the PR body or commit message on receipt; the raw text is never queued. */
  mentions?: readonly string[]
  draft?: boolean
  /** Code domain PR row this link reads provider state from. */
  codePullRequestId?: string
  /** Set only when the provider action itself opened or merged a PR, so automations fire once. */
  trigger?:
    'development.pull-request.opened' | 'development.pull-request.merged'
}

/** Process only objects from a verified repository connection, never issue-read traffic. */
export async function linkGitHubDevelopmentObject(
  connection: { tenantId: string; repositoryId: string; fullName: string },
  object: GitHubDevelopmentObject
): Promise<number> {
  const prefix = `https://github.com/${connection.fullName}/`
  if (!object.url.startsWith(prefix)) return 0
  const organizationId = await tenants.resolveOrganizationId(
    connection.tenantId
  )
  if (!organizationId) return 0
  const identifiers = extractIssueIdentifiers(
    object.branch,
    object.title,
    ...(object.mentions ?? [])
  )
  let linked = 0
  for (const identifier of identifiers) {
    const issue = await issues.retrieve(organizationId, identifier)
    if (issue.error !== null) continue
    const now = toDbUnixSeconds(nowUnixSeconds())
    await repository.upsertGitHub(
      {
        id: generateId('developmentLink'),
        tenantId: connection.tenantId,
        workItemId: issue.data.id,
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
        metadata: {
          source: 'github-webhook',
          ...(object.draft !== undefined ? { draft: object.draft } : {}),
        },
        createdAt: now,
        updatedAt: now,
      },
      organizationId,
      object.trigger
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

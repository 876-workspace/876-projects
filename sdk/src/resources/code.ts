import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  codePullRequestListSchema,
  codePullRequestSchema,
  codeRepositoryListSchema,
} from '../types/code.js'
import type { RequestOptions } from '../types.js'

const root = (organizationId: string) =>
  `/v1/organizations/${encodeURIComponent(organizationId)}`

/** Provider-neutral Code reads plus an on-demand reconcile. MCP tools come later. */
export function createCodeResource(runtime: Runtime) {
  return {
    /** Pull requests linked to an Issue, with review, checks and preview state. */
    pullRequestsByIssue(
      organizationId: string,
      issueRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/issues/${encodeURIComponent(issueRef)}/code/pull-requests`,
          signal: options.signal,
        },
        codePullRequestListSchema
      )
    },
    listRepositories(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/code/repositories`,
          signal: options.signal,
        },
        codeRepositoryListSchema
      )
    },
    /** Fetch current provider state and write it through the webhook writers. */
    reconcilePullRequest(
      organizationId: string,
      repositoryId: string,
      number: number,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/code/repositories/${encodeURIComponent(repositoryId)}/pull-requests/${number}/reconcile`,
          signal: options.signal,
        },
        codePullRequestSchema
      )
    },
  }
}

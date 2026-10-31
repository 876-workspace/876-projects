import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  mergePullRequestInputSchema,
  mergePullRequestResultSchema,
  pullRequestFilesSchema,
  pullRequestSummaryListSchema,
  type MergePullRequestInput,
  codePullRequestSchema,
  codeRepositoryListSchema,
} from '../types/code.js'
import type { RequestOptions } from '../types.js'

const root = (organizationId: string) =>
  `/v1/organizations/${encodeURIComponent(organizationId)}`

/** Provider-neutral Code reads plus an on-demand reconcile. MCP tools come later. */
export function createCodeResource(runtime: Runtime) {
  return {
    /** Pull requests linked to an Issue with server-computed readiness, verification and `stale`. */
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
        pullRequestSummaryListSchema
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
    /** Changed file names and counts, fetched live and capped at 300. */
    pullRequestFiles(
      organizationId: string,
      repositoryId: string,
      number: number,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/code/repositories/${encodeURIComponent(repositoryId)}/pull-requests/${number}/files`,
          signal: options.signal,
        },
        pullRequestFilesSchema
      )
    },
    /** Merge from Projects. The server recomputes readiness and passes the head SHA to GitHub. */
    mergePullRequest(
      organizationId: string,
      repositoryId: string,
      number: number,
      input: MergePullRequestInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/code/repositories/${encodeURIComponent(repositoryId)}/pull-requests/${number}/merge`,
          body: mergePullRequestInputSchema.parse(input),
          signal: options.signal,
        },
        mergePullRequestResultSchema
      )
    },
  }
}

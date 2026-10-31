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
import { z } from 'zod'
import type { RequestOptions } from '../types.js'

const issueBranchSchema = z.object({
  object: z.literal('projects.issue-branch'),
  name: z.string(),
  base: z.string(),
  url: z.string(),
  repositoryId: z.string(),
})
const branchCopiedSchema = z.object({
  object: z.literal('projects.issue-branch-copied'),
  name: z.string(),
})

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
    /**
     * Creates the Issue's branch on GitHub from the default branch. Needs
     * `projects.edit`; blocked while the installation is removed.
     */
    createBranch(
      organizationId: string,
      issueRef: string,
      input: { repositoryId?: string } = {},
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/issues/${encodeURIComponent(issueRef)}/code/branch`,
          body: input,
          signal: options.signal,
        },
        issueBranchSchema
      )
    },
    /** Tell the server the branch name was copied, so a start rule can fire. */
    branchCopied(
      organizationId: string,
      issueRef: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/issues/${encodeURIComponent(issueRef)}/code/branch-copied`,
          signal: options.signal,
        },
        branchCopiedSchema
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

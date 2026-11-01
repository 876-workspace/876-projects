import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { formatBranchName } from '@876/projects/branch-name'
import {
  pullRequestSummarySchema,
  codePullRequestSchema,
  codeRepositorySchema,
} from '@876/projects/code'
import { hasWriteScope, type Config } from './config.js'
import { toolError, toolSuccess, type ToolResult } from './format.js'

const issueId = z
  .string()
  .min(1)
  .describe('Existing 876 work item identifier or ID (e.g. PROJ-123).')

export const codePullRequestGetInputSchema = z
  .strictObject({
    issueId: issueId.optional(),
    repositoryId: z
      .string()
      .min(1)
      .optional()
      .describe('Connected repository ID.'),
    number: z
      .number()
      .int()
      .positive()
      .optional()
      .describe('Pull request number to filter to a single PR.'),
  })
  .refine(
    (data) => Boolean(data.issueId || (data.repositoryId && data.number)),
    {
      message: 'Provide either issueId or both repositoryId and number.',
    }
  )

export const codePullRequestGetOutputSchema = z.object({
  pullRequests: z.array(pullRequestSummarySchema),
})

export const codeBranchNameGetInputSchema = z.strictObject({
  issueId,
})

export const codeBranchNameGetOutputSchema = z.object({
  branchName: z.string(),
  issueId: z.string(),
  identifier: z.string(),
})

export const codeBranchCreateInputSchema = z.strictObject({
  issueId,
  repositoryId: z
    .string()
    .min(1)
    .optional()
    .describe(
      'Optional repository ID. If omitted, uses the project primary repository.'
    ),
})

export const codeBranchCreateOutputSchema = z.object({
  object: z.literal('projects.issue-branch'),
  name: z.string(),
  base: z.string(),
  url: z.string(),
  repositoryId: z.string(),
})

export const codeReconcileInputSchema = z.strictObject({
  repositoryId: z.string().min(1).describe('Connected repository ID.'),
  number: z
    .number()
    .int()
    .positive()
    .describe('Pull request number to reconcile.'),
})

export const codeReconcileOutputSchema = z.object({
  pullRequest: codePullRequestSchema,
})

export const githubRepositoriesListInputSchema = z.strictObject({
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe('Maximum number of repositories to return.'),
})

export const githubRepositoriesListOutputSchema = z.object({
  repositories: z.array(codeRepositorySchema),
})

export async function handleCodePullRequestGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = codePullRequestGetInputSchema.safeParse(args)
  if (!parsed.success)
    return toolError(
      'validation/invalid-arguments',
      'Provide either issueId or both repositoryId and number.'
    )
  if (parsed.data.issueId) {
    const result = await client.code.pullRequestsByIssue(
      config.organizationId,
      parsed.data.issueId
    )
    if (result.error) return toolError(result.error)
    let list = result.data.data
    if (parsed.data.number) {
      list = list.filter((pr) => pr.number === parsed.data.number)
    }
    const text = list.length
      ? list
          .map(
            (pr) =>
              `#${pr.number} ${pr.title ?? 'Untitled'} [${pr.state}] — Readiness: ${pr.readiness.state} (Checks: ${pr.checksState})`
          )
          .join('\n')
      : 'No pull requests linked.'
    return toolSuccess(text, { pullRequests: list })
  }
  if (parsed.data.repositoryId && parsed.data.number) {
    // Stored data only: this is an agent read. Refresh is `code_reconcile`.
    const result = await client.code.pullRequest(
      config.organizationId,
      parsed.data.repositoryId,
      parsed.data.number
    )
    if (result.error) return toolError(result.error)
    const pr = result.data
    return toolSuccess(
      `#${pr.number} ${pr.title ?? 'Untitled'} [${pr.state}] (Checks: ${pr.checksState})`,
      { pullRequests: [pr] }
    )
  }
  return toolError('validation/invalid-arguments', 'Invalid arguments.')
}

export async function handleCodeBranchNameGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = codeBranchNameGetInputSchema.safeParse(args)
  if (!parsed.success)
    return toolError(
      'validation/invalid-arguments',
      'Provide an existing work item identifier or ID.'
    )
  const result = await client.issues.retrieve(
    config.organizationId,
    parsed.data.issueId
  )
  if (result.error) return toolError(result.error)
  const branchName =
    result.data.branchName ??
    formatBranchName({
      identifier: result.data.identifier,
      title: result.data.title,
    })
  return toolSuccess(branchName, {
    branchName,
    issueId: result.data.id,
    identifier: result.data.identifier,
  })
}

export async function handleCodeBranchCreate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config))
    return toolError(
      'auth/write-scope-required',
      'Creating a branch requires projects:write.'
    )
  const parsed = codeBranchCreateInputSchema.safeParse(args)
  if (!parsed.success)
    return toolError(
      'validation/invalid-arguments',
      'Provide an existing work item identifier or ID.'
    )
  const result = await client.code.createBranch(
    config.organizationId,
    parsed.data.issueId,
    { repositoryId: parsed.data.repositoryId }
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(
    `Created branch ${result.data.name} on ${result.data.base}\n${result.data.url}`,
    result.data
  )
}

export async function handleCodeReconcile(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config))
    return toolError(
      'auth/write-scope-required',
      'Reconciling a pull request requires projects:write.'
    )
  const parsed = codeReconcileInputSchema.safeParse(args)
  if (!parsed.success)
    return toolError(
      'validation/invalid-arguments',
      'Provide repositoryId and pull request number.'
    )
  const result = await client.code.reconcilePullRequest(
    config.organizationId,
    parsed.data.repositoryId,
    parsed.data.number
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(
    `Reconciled PR #${result.data.number} [${result.data.state}] — Checks: ${result.data.checksState}`,
    { pullRequest: result.data }
  )
}

export async function handleGitHubRepositoriesList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = githubRepositoriesListInputSchema.safeParse(args ?? {})
  if (!parsed.success)
    return toolError(
      'validation/invalid-arguments',
      'Invalid arguments for listing repositories.'
    )
  const result = await client.code.listRepositories(config.organizationId)
  if (result.error) return toolError(result.error)
  let repos = result.data.data
  if (parsed.data.limit) {
    repos = repos.slice(0, parsed.data.limit)
  }
  const text = repos.length
    ? repos
        .map(
          (r) =>
            `${r.fullName} (${r.repositoryId}) [${r.enabled ? 'enabled' : 'disabled'}] — default branch: ${r.defaultBranch ?? 'unknown'}`
        )
        .join('\n')
    : 'No connected repositories.'
  return toolSuccess(text, { repositories: repos })
}

export function registerCodeTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  const read = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  }
  const write = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  }
  const boundary =
    (handler: (args: unknown) => Promise<ToolResult>) =>
    async (args: unknown) => {
      try {
        return await handler(args)
      } catch {
        return toolError(
          'internal/tool-error',
          'Code integration operation failed. Retry or inspect Projects activity.'
        )
      }
    }

  server.registerTool(
    'code_pull_request_get',
    {
      description:
        'Get pull request details, review state, checks rollup, and server-computed merge readiness for an Issue or repository/number. No token ever appears in output.',
      inputSchema: codePullRequestGetInputSchema,
      outputSchema: codePullRequestGetOutputSchema,
      annotations: read,
    },
    boundary((args) => handleCodePullRequestGet(client, config, args))
  )

  server.registerTool(
    'code_branch_name_get',
    {
      description:
        'Compute the standard git branch name for an Issue according to project format. Read-only.',
      inputSchema: codeBranchNameGetInputSchema,
      outputSchema: codeBranchNameGetOutputSchema,
      annotations: read,
    },
    boundary((args) => handleCodeBranchNameGet(client, config, args))
  )

  server.registerTool(
    'code_branch_create',
    {
      description:
        'Create the Issue branch on GitHub from the repository default branch. Orchestrator only.',
      inputSchema: codeBranchCreateInputSchema,
      outputSchema: codeBranchCreateOutputSchema,
      annotations: write,
    },
    boundary((args) => handleCodeBranchCreate(client, config, args))
  )

  server.registerTool(
    'code_reconcile',
    {
      description:
        'Reconcile a GitHub pull request with current remote state, updating reviews and checks. Orchestrator only.',
      inputSchema: codeReconcileInputSchema,
      outputSchema: codeReconcileOutputSchema,
      annotations: write,
    },
    boundary((args) => handleCodeReconcile(client, config, args))
  )

  server.registerTool(
    'github_repositories_list',
    {
      description:
        'List connected GitHub repositories and their configuration status. Read-only.',
      inputSchema: githubRepositoriesListInputSchema,
      outputSchema: githubRepositoriesListOutputSchema,
      annotations: read,
    },
    boundary((args) => handleGitHubRepositoriesList(client, config, args))
  )
}

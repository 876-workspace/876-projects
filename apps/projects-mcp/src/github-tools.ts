import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  githubPublicationInputSchema,
  githubPublishInputSchema,
  githubLinkInputSchema,
  githubUpdateInputSchema,
  githubPreviewSchema,
  githubPublicationResultSchema,
  githubUpdateResultSchema,
  externalWorkItemLinkSchema,
  githubIssueGetSchema,
} from '@876/projects/external-work-items'
import { hasWriteScope, type Config } from './config'
import { toolError, toolSuccess, type ToolResult } from './format'
import { withFirstUseCards } from './work-structure-cards'

const issue = z
  .string()
  .min(1)
  .describe('Existing 876 work item identifier or ID.')
export const githubIssuePreviewSchema = githubPublicationInputSchema.extend({
  issueId: issue,
})
export const githubIssuePublishSchema = githubPublishInputSchema.extend({
  issueId: issue,
})
export const githubIssueLinkSchema = githubLinkInputSchema.extend({
  issueId: issue,
})
export const githubIssueRefSchema = z.strictObject({
  issueId: issue,
  externalLinkId: z
    .string()
    .min(1)
    .describe('Stored ExternalWorkItemLink ID belonging to the work item.'),
})
export const githubIssueUpdateSchema = githubUpdateInputSchema.extend({
  issueId: issue,
  externalLinkId: z
    .string()
    .min(1)
    .describe('Stored ExternalWorkItemLink ID belonging to the work item.'),
})

export async function handleGitHubIssuePreview(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = githubIssuePreviewSchema.safeParse(args)
  if (!parsed.success)
    return toolError(
      'validation/invalid-arguments',
      'Provide an existing work item and valid formal publication content.'
    )
  const { issueId, ...input } = parsed.data
  const result = await client.externalWorkItems.preview(
    config.organizationId,
    issueId,
    input
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(
    `${result.data.repository.name}\n${result.data.githubType}: ${result.data.title}\nReview the body, warnings and duplicate candidates in structuredContent.`,
    result.data
  )
}
export async function handleGitHubIssuePublish(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config))
    return toolError(
      'auth/write-scope-required',
      'This operation requires projects:write.'
    )
  const parsed = githubIssuePublishSchema.safeParse(args)
  if (!parsed.success)
    return toolError(
      'validation/invalid-arguments',
      'Provide reviewed formal publication content and a valid work item.'
    )
  const { issueId, ...input } = parsed.data
  const result = await client.externalWorkItems.publish(
    config.organizationId,
    issueId,
    { ...input, actorUserId: config.defaultUserId }
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(
    withFirstUseCards(
      `${result.data.link.repository}#${result.data.link.externalNumber}\n${result.data.warnings.join('\n')}`,
      'github_issue_publish'
    ),
    result.data
  )
}
export async function handleGitHubIssueLink(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config))
    return toolError(
      'auth/write-scope-required',
      'This operation requires projects:write.'
    )
  const parsed = githubIssueLinkSchema.safeParse(args)
  if (!parsed.success)
    return toolError(
      'validation/invalid-arguments',
      'Provide a work item, repository and positive GitHub issue number.'
    )
  const { issueId, ...input } = parsed.data
  const result = await client.externalWorkItems.link(
    config.organizationId,
    issueId,
    { ...input, actorUserId: config.defaultUserId }
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(
    `Linked ${result.data.repository}#${result.data.externalNumber}`,
    { link: result.data }
  )
}
export async function handleGitHubIssueGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = githubIssueRefSchema.safeParse(args)
  if (!parsed.success)
    return toolError(
      'validation/invalid-arguments',
      'Provide work item and external link IDs.'
    )
  const result = await client.externalWorkItems.retrieve(
    config.organizationId,
    parsed.data.issueId,
    parsed.data.externalLinkId
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(
    `${result.data.externalIssue.repository}#${result.data.externalIssue.number} — ${result.data.externalIssue.state}\nSync: ${result.data.syncStatus}`,
    result.data
  )
}
export async function handleGitHubIssueRefresh(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config))
    return toolError(
      'auth/write-scope-required',
      'Refreshing the local snapshot requires projects:write.'
    )
  const parsed = githubIssueRefSchema.safeParse(args)
  if (!parsed.success)
    return toolError(
      'validation/invalid-arguments',
      'Provide work item and external link IDs.'
    )
  const result = await client.externalWorkItems.refresh(
    config.organizationId,
    parsed.data.issueId,
    parsed.data.externalLinkId,
    config.defaultUserId
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(
    `Refreshed ${result.data.repository}#${result.data.externalNumber}: ${result.data.externalState}`,
    { link: result.data }
  )
}
export async function handleGitHubIssueUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config))
    return toolError(
      'auth/write-scope-required',
      'This operation requires projects:write.'
    )
  const parsed = githubIssueUpdateSchema.safeParse(args)
  if (!parsed.success)
    return toolError(
      'validation/invalid-arguments',
      'Provide reviewed formal content and the current remote body hash from github_issue_get.'
    )
  const { issueId, externalLinkId, ...input } = parsed.data
  const result = await client.externalWorkItems.update(
    config.organizationId,
    issueId,
    externalLinkId,
    { ...input, actorUserId: config.defaultUserId }
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(
    withFirstUseCards(
      `Updated ${result.data.link.repository}#${result.data.link.externalNumber}\n${result.data.warnings.join('\n')}`,
      'github_issue_update'
    ),
    result.data
  )
}
export async function handleGitHubIssueUnlink(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  if (!hasWriteScope(config))
    return toolError(
      'auth/write-scope-required',
      'This operation requires projects:write.'
    )
  const parsed = githubIssueRefSchema.safeParse(args)
  if (!parsed.success)
    return toolError(
      'validation/invalid-arguments',
      'Provide work item and external link IDs.'
    )
  const result = await client.externalWorkItems.del(
    config.organizationId,
    parsed.data.issueId,
    parsed.data.externalLinkId,
    config.defaultUserId
  )
  if (result.error) return toolError(result.error)
  return toolSuccess(
    'Relationship removed. The GitHub issue is unchanged.',
    result.data
  )
}

export function registerGitHubTools(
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
          'GitHub integration operation failed. Retry or inspect Projects activity.'
        )
      }
    }
  server.registerTool(
    'github_issue_preview',
    {
      description:
        'Read-only formal publication preview for an existing 876 item. Supply reviewed Bug/Feature/Task content; searches open and closed issues and returns warnings. No GitHub mutation.',
      inputSchema: githubIssuePreviewSchema,
      outputSchema: githubPreviewSchema,
      annotations: read,
    },
    boundary((args) => handleGitHubIssuePreview(client, config, args))
  )
  server.registerTool(
    'github_issue_publish',
    {
      description:
        'Deliberately publish reviewed formal work after preview. Selective, policy-aware, retry-safe; never publish every Projects issue. Acknowledge possible duplicates explicitly or link existing work.',
      inputSchema: githubIssuePublishSchema,
      outputSchema: githubPublicationResultSchema,
      annotations: write,
    },
    boundary((args) => handleGitHubIssuePublish(client, config, args))
  )
  server.registerTool(
    'github_issue_link',
    {
      description:
        'Fetch and attach an existing GitHub issue to an 876 work item. Validates repository authorization and uniqueness; trusts no caller metadata.',
      inputSchema: githubIssueLinkSchema,
      outputSchema: z.object({ link: externalWorkItemLinkSchema }),
      annotations: write,
    },
    boundary((args) => handleGitHubIssueLink(client, config, args))
  )
  server.registerTool(
    'github_issue_get',
    {
      description:
        'Read GitHub issue, relationship and synchronization status independently. Returns the remote body hash required for an explicit update.',
      inputSchema: githubIssueRefSchema,
      outputSchema: githubIssueGetSchema,
      annotations: read,
    },
    boundary((args) => handleGitHubIssueGet(client, config, args))
  )
  server.registerTool(
    'github_issue_refresh',
    {
      description:
        'Refresh the local external snapshot; never completes Projects or mutates GitHub. Requires write scope because it updates Projects and activity.',
      inputSchema: githubIssueRefSchema,
      outputSchema: z.object({ link: externalWorkItemLinkSchema }),
      annotations: write,
    },
    boundary((args) => handleGitHubIssueRefresh(client, config, args))
  )
  server.registerTool(
    'github_issue_update',
    {
      description:
        'Explicitly update formal GitHub content. Requires current hash from get; remote edits cause conflict unless explicitly overwritten after review. Does not change the internal description.',
      inputSchema: githubIssueUpdateSchema,
      outputSchema: githubUpdateResultSchema,
      annotations: { ...write, destructiveHint: true, idempotentHint: false },
    },
    boundary((args) => handleGitHubIssueUpdate(client, config, args))
  )
  server.registerTool(
    'github_issue_unlink',
    {
      description:
        'Remove only the Projects relationship; does not close, delete or edit the GitHub issue.',
      inputSchema: githubIssueRefSchema,
      outputSchema: z.object({
        object: z.string(),
        id: z.string(),
        deleted: z.literal(true),
      }),
      annotations: { ...write, destructiveHint: true },
    },
    boundary((args) => handleGitHubIssueUnlink(client, config, args))
  )
}

import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { DiscussionPost } from '@876/projects'

import type { Config } from './config'
import { collectCursorPages } from './cursor-pages'
import {
  formatDiscussion,
  formatDiscussionList,
  formatDiscussionPosts,
  formatTruncationWarning,
  toolError,
  toolSuccess,
  withToolErrorBoundary,
  type ToolResult,
} from './format'
import {
  discussionGetSchema,
  discussionGetOutputSchema,
  discussionPostsListSchema,
  discussionPostsListOutputSchema,
  discussionsListOutputSchema,
  discussionsListSchema,
} from './schemas'

/**
 * Intake completeness cap for discussion replies. Longer threads are cut
 * with a truthful warning; `discussion_posts_list` pages the remainder.
 */
export const MAX_INTAKE_POSTS = 1000

const POST_PAGE_SIZE = 100

function invalidArguments(error: z.ZodError): ToolResult {
  return toolError({
    code: 'validation/invalid-arguments',
    message: error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join(', '),
  })
}

async function collectPosts(
  client: ProjectsOperatorClient,
  organizationId: string,
  project: string,
  discussion: string,
  maxTotal: number
): Promise<
  | {
      data: {
        posts: DiscussionPost[]
        totalCount: number | null
        truncated: boolean
      }
      error: null
    }
  | { data: null; error: { code: string; message: string } }
> {
  const collected = await collectCursorPages({
    fetchPage: (page) =>
      client.discussions.listPosts(organizationId, project, discussion, {
        limit: page.limit,
        ...(page.startingAfter !== undefined
          ? { startingAfter: page.startingAfter }
          : {}),
      }),
    pageSize: POST_PAGE_SIZE,
    maxTotal: Math.min(maxTotal, MAX_INTAKE_POSTS),
  })
  if (collected.error !== null) return collected
  return {
    data: {
      posts: collected.data.items,
      totalCount: collected.data.totalCount,
      truncated: collected.data.truncated,
    },
    error: null,
  }
}

export async function handleDiscussionsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = discussionsListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)

  const result = await client.discussions.list(
    config.organizationId,
    parsed.data.project,
    {
      ...(parsed.data.limit !== undefined ? { limit: parsed.data.limit } : {}),
      ...(parsed.data.startingAfter !== undefined
        ? { startingAfter: parsed.data.startingAfter }
        : {}),
    }
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatDiscussionList(result.data.data), {
    discussions: result.data.data,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
  })
}

export async function handleDiscussionGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = discussionGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)

  const result = await client.discussions.retrieve(
    config.organizationId,
    parsed.data.project,
    parsed.data.discussion
  )
  if (result.error !== null) return toolError(result.error)

  if (parsed.data.includePosts === false)
    return toolSuccess(formatDiscussion(result.data), {
      discussion: result.data,
    })

  const collected = await collectPosts(
    client,
    config.organizationId,
    parsed.data.project,
    parsed.data.discussion,
    parsed.data.postLimit ?? MAX_INTAKE_POSTS
  )
  if (collected.error !== null) return toolError(collected.error)

  const warning = collected.data.truncated
    ? formatTruncationWarning({
        shown: collected.data.posts.length,
        total: collected.data.totalCount,
        noun: 'posts',
        resumeHint: 'page the remainder with `discussion_posts_list`',
      })
    : null
  const text = [
    formatDiscussion(result.data),
    '',
    formatDiscussionPosts(collected.data.posts),
    ...(warning !== null ? ['', warning] : []),
  ].join('\n')

  return toolSuccess(text, {
    discussion: result.data,
    posts: collected.data.posts,
    postTotalCount: collected.data.totalCount,
    postsTruncated: collected.data.truncated,
  })
}

export async function handleDiscussionPostsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = discussionPostsListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)

  const result = await client.discussions.listPosts(
    config.organizationId,
    parsed.data.project,
    parsed.data.discussion,
    {
      ...(parsed.data.limit !== undefined ? { limit: parsed.data.limit } : {}),
      ...(parsed.data.startingAfter !== undefined
        ? { startingAfter: parsed.data.startingAfter }
        : {}),
    }
  )
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(formatDiscussionPosts(result.data.data), {
    posts: result.data.data,
    totalCount: result.data.total_count,
    hasMore: result.data.has_more,
  })
}

export function registerDiscussionTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  const readOnly = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  } as const
  server.registerTool(
    'discussions_list',
    {
      description:
        'List project discussions oldest first with pagination state. Discussions carry decisions and context that issues alone miss; read them at intake when the project has any.',
      inputSchema: discussionsListSchema,
      outputSchema: discussionsListOutputSchema,
      annotations: readOnly,
    },
    withToolErrorBoundary((args) => handleDiscussionsList(client, config, args))
  )
  server.registerTool(
    'discussion_get',
    {
      description:
        'Retrieve one discussion with its replies oldest first up to the intake cap. A truncation warning names the remainder; page it with discussion_posts_list.',
      inputSchema: discussionGetSchema,
      outputSchema: discussionGetOutputSchema,
      annotations: readOnly,
    },
    withToolErrorBoundary((args) => handleDiscussionGet(client, config, args))
  )
  server.registerTool(
    'discussion_posts_list',
    {
      description:
        'List one discussion’s replies oldest first with pagination state. Use it to continue a thread that discussion_get truncated.',
      inputSchema: discussionPostsListSchema,
      outputSchema: discussionPostsListOutputSchema,
      annotations: readOnly,
    },
    withToolErrorBoundary((args) =>
      handleDiscussionPostsList(client, config, args)
    )
  )
}

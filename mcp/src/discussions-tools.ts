import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { DiscussionPost } from '@876/projects'

import type { Config } from './config.js'
import { formatContinuation, pageContinuation } from './continuation.js'
import {
  collectCursorPages,
  MAX_INTAKE_CONTENT_BYTES,
  type CollectStop,
  type Continuation,
} from './cursor-pages.js'
import {
  formatDiscussion,
  formatDiscussionList,
  formatDiscussionPosts,
  toolError,
  toolSuccess,
  withToolErrorBoundary,
  type ToolResult,
} from './format.js'
import {
  discussionGetSchema,
  discussionGetOutputSchema,
  discussionPostsListSchema,
  discussionPostsListOutputSchema,
  discussionsListOutputSchema,
  discussionsListSchema,
} from './schemas.js'

/**
 * Intake completeness cap for discussion replies. Longer threads are cut
 * with a truthful warning; `discussion_post.list` pages the remainder.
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
        startedAfter: string | null
        totalCount: number | null
        stoppedBy: CollectStop
      } & Continuation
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
    sizeBudget: {
      maxBytes: MAX_INTAKE_CONTENT_BYTES,
      sizeOf: (post) => post.body.length,
    },
  })
  if (collected.error !== null) return collected
  return {
    data: {
      posts: collected.data.items,
      startedAfter: collected.data.startedAfter,
      totalCount: collected.data.totalCount,
      stoppedBy: collected.data.stoppedBy,
      ...(collected.data.hasMore
        ? { hasMore: true as const, next: collected.data.next }
        : { hasMore: false as const, next: null }),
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
      ...(parsed.data.ref ? { issueRef: parsed.data.ref } : {}),
      ...(parsed.data.limit !== undefined ? { limit: parsed.data.limit } : {}),
      ...(parsed.data.startingAfter !== undefined
        ? { startingAfter: parsed.data.startingAfter }
        : {}),
    }
  )
  if (result.error !== null) return toolError(result.error)

  const continued = pageContinuation({
    items: result.data.data,
    hasMore: result.data.has_more,
    ...(parsed.data.startingAfter !== undefined
      ? { startingAfter: parsed.data.startingAfter }
      : {}),
    totalCount: result.data.total_count,
  })
  if (continued.error !== null) return toolError(continued.error)
  const continuationText = formatContinuation({
    noun: 'posts',
    nounSingular: 'post',
    shown: result.data.data.length,
    startedAfter: continued.data.startedAfter,
    totalCount: continued.data.totalCount,
    continuation: continued.data,
    tool: 'discussion.list',
    args: [
      { name: 'project', value: parsed.data.project },
      ...(parsed.data.ref ? [{ name: 'ref', value: parsed.data.ref }] : []),
      ...(parsed.data.limit !== undefined
        ? [{ name: 'limit', value: parsed.data.limit }]
        : []),
    ],
    cursorParam: 'startingAfter',
  })
  const text = [
    formatDiscussionList(result.data.data),
    ...(continuationText !== null ? ['', continuationText] : []),
  ].join('\n')

  return toolSuccess(text, {
    discussions: result.data.data,
    totalCount: result.data.total_count,
    hasMore: continued.data.hasMore,
    nextStartingAfter: continued.data.next,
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

  const continuationText = formatContinuation({
    noun: 'replies',
    nounSingular: 'reply',
    shown: collected.data.posts.length,
    startedAfter: collected.data.startedAfter,
    totalCount: collected.data.totalCount,
    stoppedBy: collected.data.stoppedBy,
    continuation: collected.data,
    tool: 'discussion_post.list',
    args: [
      { name: 'project', value: parsed.data.project },
      { name: 'discussion', value: parsed.data.discussion },
    ],
    cursorParam: 'startingAfter',
  })
  const text = [
    formatDiscussion(result.data),
    '',
    formatDiscussionPosts(collected.data.posts),
    ...(continuationText !== null ? ['', continuationText] : []),
  ].join('\n')

  return toolSuccess(text, {
    discussion: result.data,
    posts: collected.data.posts,
    postTotalCount: collected.data.totalCount,
    hasMore: collected.data.hasMore,
    nextStartingAfter: collected.data.next,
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

  const continued = pageContinuation({
    items: result.data.data,
    hasMore: result.data.has_more,
    ...(parsed.data.startingAfter !== undefined
      ? { startingAfter: parsed.data.startingAfter }
      : {}),
    totalCount: result.data.total_count,
  })
  if (continued.error !== null) return toolError(continued.error)
  const continuationText = formatContinuation({
    noun: 'replies',
    nounSingular: 'reply',
    shown: result.data.data.length,
    startedAfter: continued.data.startedAfter,
    totalCount: continued.data.totalCount,
    continuation: continued.data,
    tool: 'discussion_post.list',
    args: [
      { name: 'project', value: parsed.data.project },
      { name: 'discussion', value: parsed.data.discussion },
      ...(parsed.data.limit !== undefined
        ? [{ name: 'limit', value: parsed.data.limit }]
        : []),
    ],
    cursorParam: 'startingAfter',
  })
  const text = [
    formatDiscussionPosts(result.data.data),
    ...(continuationText !== null ? ['', continuationText] : []),
  ].join('\n')

  return toolSuccess(text, {
    posts: result.data.data,
    totalCount: result.data.total_count,
    hasMore: continued.data.hasMore,
    nextStartingAfter: continued.data.next,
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
    'discussion.list',
    {
      description:
        'List project Posts pinned first, then newest root first, with pagination. Posts carry decisions and context that issues alone miss. Read-only; does not create Posts or Replies.',
      inputSchema: discussionsListSchema,
      outputSchema: discussionsListOutputSchema,
      annotations: readOnly,
    },
    withToolErrorBoundary((args) => handleDiscussionsList(client, config, args))
  )
  server.registerTool(
    'discussion.get',
    {
      description:
        'Retrieve one Post with its replies oldest first up to the intake cap. Read-only; does not create Posts or Replies. When replies remain, the response names the exact projects_read resource discussion_post action list call and cursor to continue.',
      inputSchema: discussionGetSchema,
      outputSchema: discussionGetOutputSchema,
      annotations: readOnly,
    },
    withToolErrorBoundary((args) => handleDiscussionGet(client, config, args))
  )
  server.registerTool(
    'discussion_post.list',
    {
      description:
        'List one Post’s replies oldest first with pagination state. Read-only; does not create Posts or Replies. Use it to continue a thread that projects_read resource discussion action get truncated.',
      inputSchema: discussionPostsListSchema,
      outputSchema: discussionPostsListOutputSchema,
      annotations: readOnly,
    },
    withToolErrorBoundary((args) =>
      handleDiscussionPostsList(client, config, args)
    )
  )
}

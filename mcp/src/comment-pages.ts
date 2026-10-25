import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { ClientError, Comment } from '@876/projects/contracts'

import {
  collectCursorPages,
  MAX_INTAKE_CONTENT_BYTES,
  type CollectCursorPagesResult,
  type CollectStop,
  type Continuation,
} from './cursor-pages.js'

/**
 * Intake completeness cap for comment threads. Threads longer than this are
 * cut with a resumable cursor instead of silently dropping the tail.
 */
export const MAX_INTAKE_COMMENTS = 1000

const COMMENT_PAGE_SIZE = 100

export type CollectedComments = {
  comments: Comment[]
  startedAfter: string | null
  totalCount: number | null
  stoppedBy: CollectStop
} & Continuation

export type CollectCommentsResult =
  { data: CollectedComments; error: null } | { data: null; error: ClientError }

export type CollectCommentsOptions = {
  order?: 'oldest' | 'newest'
  maxTotal?: number
  startingAfter?: string
}

function toCollectedComments(
  result: CollectCursorPagesResult<Comment>
): CollectCommentsResult {
  if (result.error !== null) return result
  return {
    data: {
      comments: result.data.items,
      startedAfter: result.data.startedAfter,
      totalCount: result.data.totalCount,
      stoppedBy: result.data.stoppedBy,
      ...(result.data.hasMore
        ? { hasMore: true as const, next: result.data.next }
        : { hasMore: false as const, next: null }),
    },
    error: null,
  }
}

/**
 * Walks an issue's comment pages oldest-first up to the intake cap, so
 * intake tools return complete threads instead of one silent page. When
 * the cap cuts the thread, `hasMore` carries the exact resume cursor.
 */
export async function collectIssueComments(
  client: ProjectsOperatorClient,
  organizationId: string,
  issueRef: string,
  options: CollectCommentsOptions = {}
): Promise<CollectCommentsResult> {
  return toCollectedComments(
    await collectCursorPages({
      fetchPage: (page) =>
        client.comments.list(organizationId, issueRef, {
          ...(options.order ? { order: options.order } : {}),
          limit: page.limit,
          ...(page.startingAfter !== undefined
            ? { startingAfter: page.startingAfter }
            : {}),
        }),
      pageSize: COMMENT_PAGE_SIZE,
      maxTotal: options.maxTotal ?? MAX_INTAKE_COMMENTS,
      sizeBudget: {
        maxBytes: MAX_INTAKE_CONTENT_BYTES,
        sizeOf: (comment) => comment.body.length,
      },
      ...(options.startingAfter !== undefined
        ? { startingAfter: options.startingAfter }
        : {}),
    })
  )
}

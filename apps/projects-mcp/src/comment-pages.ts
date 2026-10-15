import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { ClientError, Comment } from '@876/projects/contracts'

import {
  collectCursorPages,
  type CollectCursorPagesResult,
} from './cursor-pages'

/**
 * Intake completeness cap for comment threads. Threads longer than this are
 * cut with a truthful warning instead of silently dropping the tail.
 */
export const MAX_INTAKE_COMMENTS = 1000

const COMMENT_PAGE_SIZE = 100

export type CollectedComments = {
  comments: Comment[]
  totalCount: number | null
  truncated: boolean
}

export type CollectCommentsResult =
  { data: CollectedComments; error: null } | { data: null; error: ClientError }

export type CollectCommentsOptions = {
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
      totalCount: result.data.totalCount,
      truncated: result.data.truncated,
    },
    error: null,
  }
}

/**
 * Walks an issue's comment pages oldest-first up to the intake cap, so
 * intake tools return complete threads instead of one silent page. Callers
 * report `truncated` with the total whenever the cap cuts the thread.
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
          limit: page.limit,
          ...(page.startingAfter !== undefined
            ? { startingAfter: page.startingAfter }
            : {}),
        }),
      pageSize: COMMENT_PAGE_SIZE,
      maxTotal: options.maxTotal ?? MAX_INTAKE_COMMENTS,
      ...(options.startingAfter !== undefined
        ? { startingAfter: options.startingAfter }
        : {}),
    })
  )
}

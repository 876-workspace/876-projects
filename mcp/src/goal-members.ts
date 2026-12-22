import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { ClientError, Issue } from '@876/projects/contracts'

import {
  collectCursorPages,
  type CollectCursorPagesResult,
  type CollectStop,
  type Continuation,
} from './cursor-pages.js'

/** Members returned by one call; a cursor reaches the rest. */
export const GOAL_MEMBER_PAGE_SIZE = 25

export type CollectedGoalMembers = {
  issues: Issue[]
  startedAfter: string | null
  totalCount: number | null
  stoppedBy: CollectStop
} & Continuation

export type CollectGoalMembersResult =
  | { data: CollectedGoalMembers; error: null }
  | { data: null; error: ClientError }

function toCollectedMembers(
  result: CollectCursorPagesResult<Issue>
): CollectGoalMembersResult {
  if (result.error !== null) return result
  return {
    data: {
      issues: result.data.items,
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

export type CollectGoalMembersOptions = {
  startingAfter?: string
}

/**
 * Reads one page of a goal's member issues, newest first. `goalId` is the
 * database id: the Issue filter does not match a Goal key. When more members
 * remain, `hasMore` carries the exact cursor for them.
 */
export async function collectGoalMembers(
  client: ProjectsOperatorClient,
  organizationId: string,
  goalId: string,
  options: CollectGoalMembersOptions = {}
): Promise<CollectGoalMembersResult> {
  return toCollectedMembers(
    await collectCursorPages({
      fetchPage: (page) =>
        client.issues.list(organizationId, {
          goalId,
          order: 'created',
          limit: page.limit,
          ...(page.startingAfter !== undefined
            ? { startingAfter: page.startingAfter }
            : {}),
        }),
      pageSize: GOAL_MEMBER_PAGE_SIZE,
      maxTotal: GOAL_MEMBER_PAGE_SIZE,
      ...(options.startingAfter !== undefined
        ? { startingAfter: options.startingAfter }
        : {}),
    })
  )
}

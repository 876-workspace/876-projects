import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { ClientError, Issue } from '@876/projects/contracts'

import {
  collectCursorPages,
  MAX_INTAKE_CONTENT_BYTES,
  type CollectCursorPagesResult,
  type CollectStop,
  type Continuation,
} from './cursor-pages.js'

/**
 * Intake completeness cap for goal membership. Larger goals are
 * cut with a resumable cursor instead of silently dropping members.
 */
export const MAX_INTAKE_MEMBERS = 1000

const MEMBER_PAGE_SIZE = 100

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
 * Walks a goal's member issues newest-first up to the intake cap.
 * When the cap cuts the membership, `hasMore` carries the exact cursor
 * for the remainder.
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
      pageSize: MEMBER_PAGE_SIZE,
      maxTotal: MAX_INTAKE_MEMBERS,
      sizeBudget: {
        maxBytes: MAX_INTAKE_CONTENT_BYTES,
        sizeOf: (issue) => issue.identifier.length + issue.title.length,
      },
      ...(options.startingAfter !== undefined
        ? { startingAfter: options.startingAfter }
        : {}),
    })
  )
}

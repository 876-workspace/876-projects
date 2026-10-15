import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { ClientError, Issue } from '@876/projects/contracts'

import {
  collectCursorPages,
  type CollectCursorPagesResult,
} from './cursor-pages'

/**
 * Intake completeness cap for milestone membership. Larger milestones are
 * cut with a truthful warning instead of silently dropping members.
 */
export const MAX_INTAKE_MEMBERS = 1000

const MEMBER_PAGE_SIZE = 100

export type CollectedMilestoneMembers = {
  issues: Issue[]
  totalCount: number | null
  truncated: boolean
}

export type CollectMilestoneMembersResult =
  | { data: CollectedMilestoneMembers; error: null }
  | { data: null; error: ClientError }

function toCollectedMembers(
  result: CollectCursorPagesResult<Issue>
): CollectMilestoneMembersResult {
  if (result.error !== null) return result
  return {
    data: {
      issues: result.data.items,
      totalCount: result.data.totalCount,
      truncated: result.data.truncated,
    },
    error: null,
  }
}

/**
 * Walks a milestone's member issues newest-first up to the intake cap.
 * Callers report `truncated` with the total whenever the cap cuts members.
 */
export async function collectMilestoneMembers(
  client: ProjectsOperatorClient,
  organizationId: string,
  milestoneId: string
): Promise<CollectMilestoneMembersResult> {
  return toCollectedMembers(
    await collectCursorPages({
      fetchPage: (page) =>
        client.issues.list(organizationId, {
          milestoneId,
          order: 'created',
          limit: page.limit,
          ...(page.startingAfter !== undefined
            ? { startingAfter: page.startingAfter }
            : {}),
        }),
      pageSize: MEMBER_PAGE_SIZE,
      maxTotal: MAX_INTAKE_MEMBERS,
    })
  )
}

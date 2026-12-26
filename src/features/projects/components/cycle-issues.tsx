'use client'

import { useCallback } from 'react'
import type { Issue } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'

import {
  RecordIssuesSection,
  type RecordIssues,
} from '@/features/projects/issues/record-issues'
import { cyclesClient } from '@/lib/client/cycles'

/** Every work item of the cycle, with Remove in each row's menu. */
export function CycleIssues({
  cycleId,
  issues,
  canEdit,
  onError,
}: {
  cycleId: string
  issues: RecordIssues
  canEdit: boolean
  onError: (error: { code: string; message: string }) => void
}) {
  const router = useRouter()
  const rowActions = useCallback(
    (issue: Issue) => [
      {
        label: 'Remove from cycle',
        onSelect: () =>
          void cyclesClient.unassignIssue(cycleId, issue.id).then((result) => {
            if (result.error) onError(result.error)
            else router.refresh()
          }),
      },
    ],
    [cycleId, onError, router]
  )
  return (
    <RecordIssuesSection
      issues={issues}
      title="Work items"
      empty="No work items assigned"
      rowActions={canEdit ? rowActions : undefined}
    />
  )
}

'use client'

import type { BulkIssueOperation, Issue } from '@876/projects/contracts'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { toast } from '@/components/ui/components/sonner'
import { applyOptimisticIssuePatch } from '@/features/projects/issue-optimistic'
import { useIssueSelection } from '@/features/projects/issue-selection'
import { issuesClient } from '@/lib/client'

import {
  announceIssueAction,
  announceIssueFailure,
  currentIssueRevision,
  offerIssueUndo,
  projectMoveIsLossless,
  recordIssueRevision,
} from './issue-property-mutation.js'

/**
 * Builds the inverse of a bulk operation from an issue's previous values. A
 * project move only inverts when it cleared nothing and reassigned no team;
 * otherwise it returns null so no undo is offered.
 */
export function inverseOperation(
  issue: Issue,
  operation: BulkIssueOperation,
  after?: Issue
): BulkIssueOperation | null {
  switch (operation.type) {
    case 'set-status':
      return { type: 'set-status', value: issue.status }
    case 'set-priority':
      return { type: 'set-priority', value: issue.priority }
    case 'set-assignee':
      return { type: 'set-assignee', userId: issue.assigneeUserId }
    case 'set-estimate':
      return { type: 'set-estimate', estimate: issue.estimate }
    case 'set-due-date':
      return { type: 'set-due-date', dueDate: issue.dueDate }
    case 'set-cycle':
      return { type: 'set-cycle', cycleId: issue.cycleId }
    case 'set-goal':
      return { type: 'set-goal', goalId: issue.goal?.id ?? null }
    case 'set-parent':
      return { type: 'set-parent', parentIssueId: issue.parentIssueId }
    case 'set-project':
      return after && projectMoveIsLossless(issue, after)
        ? { type: 'set-project', projectId: issue.projectId }
        : null
    case 'add-label':
    case 'remove-label':
      return {
        type: issue.labels.some((label) => label.id === operation.labelId)
          ? 'add-label'
          : 'remove-label',
        labelId: operation.labelId,
      }
    default:
      return null
  }
}

/**
 * One bulk request for the current selection. When every selected issue can
 * be inverted losslessly, the completion offers a single undo that sends one
 * revision-guarded bulk request with each issue's previous value.
 */
export function useIssueBulkUpdate(issues: readonly Issue[]) {
  const router = useRouter()
  const { selectedIds, clear } = useIssueSelection()
  const [pending, setPending] = useState(false)
  const selected = issues.filter((issue) => selectedIds.has(issue.id))

  async function mutate(operation: BulkIssueOperation): Promise<boolean> {
    if (pending || selected.length === 0) return false
    setPending(true)
    const rollback = applyOptimisticIssuePatch(
      selected.map((issue) => issue.id),
      operation
    )
    let settled = false
    try {
      const expectedRevisions = Object.fromEntries(
        selected.map((issue) => [
          issue.id,
          currentIssueRevision(issue.identifier, issue.revision),
        ])
      )
      const result = await issuesClient.bulkUpdate({
        issueIds: selected.map((issue) => issue.id),
        operations: [operation],
        expectedRevisions,
      })
      if (result.error) {
        rollback()
        settled = true
        const message =
          result.error.code === 'projects/issue-revision-conflict'
            ? 'Some issues changed elsewhere. Showing the latest versions.'
            : result.error.message
        toast.error(message)
        announceIssueFailure(message)
        router.refresh()
        return false
      }

      const updated = result.data?.data ?? []
      updated.forEach((issue) =>
        recordIssueRevision(issue.identifier, issue.revision)
      )
      const inverses = selected.map(
        (issue) =>
          [
            issue.id,
            inverseOperation(
              issue,
              operation,
              updated.find((entry) => entry.id === issue.id)
            ),
          ] as const
      )
      const reversible =
        result.data != null &&
        updated.length === selected.length &&
        selected.every(
          (issue) =>
            expectedRevisions[issue.id] === issue.revision &&
            updated.some((entry) => entry.id === issue.id)
        ) &&
        inverses.every(([, inverse]) => inverse !== null)

      if (reversible) {
        const operationsByIssue = Object.fromEntries(
          inverses.map(([id, inverse]) => [id, [inverse!]])
        )
        const undoRevisions = Object.fromEntries(
          updated.map((issue) => [issue.id, issue.revision])
        )
        offerIssueUndo(async () => {
          const undo = await issuesClient.bulkUpdate({
            issueIds: selected.map((issue) => issue.id),
            operations: [inverses[0][1]!],
            operationsByIssue,
            expectedRevisions: undoRevisions,
          })
          if (undo.error || !undo.data) {
            const message =
              undo.error?.code === 'projects/issue-revision-conflict'
                ? 'Undo failed because some issues changed elsewhere.'
                : (undo.error?.message ?? 'Undo failed.')
            toast.error(message)
            announceIssueFailure(message)
          } else {
            undo.data.data.forEach((issue) =>
              recordIssueRevision(issue.identifier, issue.revision)
            )
            toast.success('Change undone')
            announceIssueAction('Change undone')
          }
          router.refresh()
        })
      } else {
        toast.success('Issues updated')
        announceIssueAction('Issues updated')
      }
      clear()
      router.refresh()
      // Keep the preview until the refreshed rows land, then drop it.
      settled = true
      setTimeout(rollback, 2000)
      return true
    } finally {
      // A thrown request must not leave the preview behind.
      if (!settled) rollback()
      setPending(false)
    }
  }

  return { mutate, pending, selected }
}

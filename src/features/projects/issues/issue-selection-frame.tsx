'use client'

import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'
import type { Issue } from '@876/projects/contracts'

import { isEditableTarget } from '@/components/patterns/command-menu'
import { IssueBulkActions } from '@/features/projects/components/issue-bulk-actions'
import { IssueSelectionBar } from '@/features/projects/components/issue-selection-bar'
import { IssueSelectionCommands } from '@/features/projects/components/issue-selection-commands'
import {
  IssueSelectionProvider,
  useIssueSelection,
} from '@/features/projects/issue-selection'

import { useIssuesContext } from './issues-context'

const ROW = '[data-issue-id]'

/**
 * Selection for the Issues on screen: X on a focused row, Shift with the
 * arrows or a click for a range, Cmd+A for all, Escape for none. The bar and
 * the command menu then act on what is selected.
 */
export function IssueSelectionFrame({
  issues,
  children,
}: {
  issues: readonly Issue[]
  children: ReactNode
}) {
  const { reference } = useIssuesContext()
  const shared = {
    issues,
    statuses: reference.statuses,
    projects: reference.projects,
    members: reference.members,
    labels: reference.labels,
    currentUserId: reference.currentUserId,
  }
  return (
    <IssueSelectionProvider visibleIds={issues.map((issue) => issue.id)}>
      <SelectionKeys>{children}</SelectionKeys>
      <IssueSelectionBar>
        <IssueBulkActions {...shared} />
      </IssueSelectionBar>
      <IssueSelectionCommands {...shared} />
    </IssueSelectionProvider>
  )
}

function SelectionKeys({ children }: { children: ReactNode }) {
  const selection = useIssueSelection()

  /** The rows as drawn: groups and collapsed sections decide the order. */
  function drawnRows(from: Element): HTMLElement[] {
    return Array.from(from.querySelectorAll<HTMLElement>(ROW))
  }
  const idsOf = (rows: readonly HTMLElement[]) =>
    rows.map((row) => row.dataset.issueId!)

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      if (selection.selectedIds.size === 0) return
      event.preventDefault()
      selection.clear()
      return
    }
    if (!(event.target instanceof Element) || isEditableTarget(event.target))
      return
    const rows = drawnRows(event.currentTarget)
    if (
      (event.metaKey || event.ctrlKey) &&
      event.key.toLowerCase() === 'a' &&
      event.target.closest(ROW)
    ) {
      event.preventDefault()
      selection.selectAll(idsOf(rows))
      return
    }
    // The rest acts on the row that has the focus, not on a control inside it.
    const index = rows.indexOf(event.target as HTMLElement)
    if (index < 0) return
    if (
      event.key.toLowerCase() === 'x' &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      event.preventDefault()
      selection.toggle(rows[index]!.dataset.issueId!)
    } else if (
      event.shiftKey &&
      (event.key === 'ArrowDown' || event.key === 'ArrowUp')
    ) {
      const next = rows[index + (event.key === 'ArrowDown' ? 1 : -1)]
      if (!next) return
      event.preventDefault()
      selection.selectRange(next.dataset.issueId!, idsOf(rows))
      next.focus()
    }
  }

  function onClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (!event.shiftKey || !(event.target instanceof Element)) return
    const row = event.target.closest<HTMLElement>(ROW)
    if (!row || !event.target.closest('[role="checkbox"]')) return
    event.preventDefault()
    event.stopPropagation()
    selection.selectRange(
      row.dataset.issueId!,
      idsOf(drawnRows(event.currentTarget))
    )
  }

  return (
    <div
      data-slot="issue-selection"
      onKeyDown={onKeyDown}
      onClickCapture={onClickCapture}
    >
      {children}
    </div>
  )
}

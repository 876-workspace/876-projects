'use client'

import type { ReactNode } from 'react'
import { useIssueSelection } from '@/features/projects/issue-selection'
import { Button } from '@/design-system/primitives/button'

/**
 * Floating selection summary. The children slot is where bulk actions land.
 */
export function IssueSelectionBar({ children }: { children?: ReactNode }) {
  const { selectedIds, clear } = useIssueSelection()
  if (selectedIds.size === 0) return null

  return (
    <div
      role="toolbar"
      aria-label="Selected issue actions"
      className="border-line bg-raised shadow-pop rounded-control fixed inset-x-3 bottom-3 z-30 mx-auto flex max-w-xl flex-wrap items-center gap-2 border px-3 py-2"
    >
      <span
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="text-fg text-small font-medium tabular-nums"
      >
        {selectedIds.size} selected
      </span>
      <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">
        {children}
        <Button variant="ghost" size="sm" onClick={clear}>
          Clear
        </Button>
      </div>
    </div>
  )
}

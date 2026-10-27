'use client'

import { useIssueSelectionOptional } from '@/features/projects/issue-selection'

export function IssueBoardSelection({
  id,
  identifier,
}: {
  id: string
  identifier: string
}) {
  const selection = useIssueSelectionOptional()
  if (!selection) return null
  return (
    <input
      type="checkbox"
      aria-label={`Select ${identifier}`}
      checked={selection.selectedIds.has(id)}
      onChange={() => {}}
      onClick={(event) => {
        event.stopPropagation()
        if (event.shiftKey) selection.selectRange(id, selection.visibleIds)
        else selection.toggle(id)
      }}
    />
  )
}

export function IssueBoardSelectAll({ ids }: { ids: readonly string[] }) {
  const selection = useIssueSelectionOptional()
  if (!selection || ids.length === 0) return null
  const allSelected = ids.every((id) => selection.selectedIds.has(id))
  return (
    <label className="text-fg-muted text-caption flex items-center gap-2">
      <input
        type="checkbox"
        checked={allSelected}
        onChange={() =>
          allSelected ? selection.clear() : selection.selectAll(ids)
        }
      />
      Select all visible issues
    </label>
  )
}

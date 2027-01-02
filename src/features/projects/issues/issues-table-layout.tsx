'use client'

import { useMemo } from 'react'
import type { Issue } from '@876/projects/contracts'
import type { RowSelectionState } from '@tanstack/react-table'

import { Card } from '@/design-system/data/card'
import { DataTable } from '@/design-system/data/data-table'
import { viewTableProps } from '@/design-system/data/table-view'
import { useResourceViewContext } from '@/design-system/views'
import { useIssueSelection } from '@/features/projects/issue-selection'

import { issueColumns } from './issue-columns'
import { issueGroupLabel, issueGroupValue } from './issue-groups'
import { useIssueHref } from './issue-href'
import { issuePhoneRow } from './issue-phone-row'
import { IssueRowMenu, useIssueRowMenus } from './issue-row-menu'
import { useIssuesContext } from './issues-context'

/** The row menu's column: not part of the view, so it always comes last. */
const MENU_COLUMN = {
  id: 'actions',
  size: 48,
  enableSorting: false,
  meta: { cellClassName: 'px-1 text-right' },
  header: () => <span className="sr-only">Actions</span>,
  cell: ({ row }: { row: { original: Issue } }) => (
    <IssueRowMenu issue={row.original} />
  ),
}

export function IssuesTableLayout({
  issues,
  surface,
}: {
  issues: Issue[]
  surface?: 'page'
}) {
  const view = useResourceViewContext()
  const { reference } = useIssuesContext()
  const hrefFor = useIssueHref()
  const selection = useIssueSelection()
  const { setOpenId } = useIssueRowMenus()
  const cells = useMemo(
    () => issueColumns(reference, hrefFor),
    [reference, hrefFor]
  )
  const phoneRow = useMemo(
    () => issuePhoneRow({ userLabels: reference.userLabels, hrefFor }),
    [reference, hrefFor]
  )
  const { columns, ...table } = viewTableProps(view, cells, {
    rows: issues,
    groupValue: issueGroupValue,
    groupLabel: (issue, field) =>
      issueGroupLabel(issue, field, reference, view.relationLabels),
  })
  const rowSelection: RowSelectionState = Object.fromEntries(
    [...selection.selectedIds].map((id) => [id, true as const])
  )

  return (
    <Card
      className="px-card"
      data-list-surface={surface === 'page' ? '' : undefined}
    >
      <DataTable
        {...table}
        columns={[...columns, MENU_COLUMN]}
        data={issues}
        caption="Issues"
        phoneRow={phoneRow}
        getRowHref={(issue) => hrefFor(issue.identifier)}
        getRowProps={(issue) => ({ 'data-issue-id': issue.id })}
        onRowFocus={(issue) => selection.highlight(issue.id)}
        onRowContextMenu={(issue, event) => {
          event.preventDefault()
          setOpenId(issue.id)
        }}
        enableRowSelection
        rowSelection={rowSelection}
        onRowSelectionStateChange={(update) => {
          const next =
            typeof update === 'function' ? update(rowSelection) : update
          const ids = Object.keys(next).filter((id) => next[id])
          const changed = [
            ...new Set([...ids, ...selection.selectedIds]),
          ].filter((id) => Boolean(next[id]) !== selection.selectedIds.has(id))
          if (ids.length === 0) selection.clear()
          else if (changed.length === 1) selection.toggle(changed[0]!)
          else selection.selectAll(ids)
        }}
      />
    </Card>
  )
}

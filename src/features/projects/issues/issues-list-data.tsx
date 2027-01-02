'use client'

import { useMemo, useState } from 'react'
import type { Issue } from '@876/projects/contracts'

import { PhoneRecordListLoading } from '@/components/ui/phone-list'
import { useIsCompact } from '@/design-system/adaptive/environment/use-size-class'
import {
  chooseListState,
  isOnline,
} from '@/design-system/adaptive/resource-list/list-state'
import { ListStateView } from '@/design-system/adaptive/resource-list/list-state-view'
import { PhoneListBody } from '@/design-system/adaptive/resource-list/phone-list-body'
import { DataTablePagination } from '@/design-system/data/data-table-pagination'
import { DataTableSkeleton } from '@/design-system/data/data-table-skeleton'
import { Skeleton } from '@/design-system/data/skeleton'
import { useResourceViewContext, ViewNeedsRepair } from '@/design-system/views'
import { IssueActionsMenu } from '@/features/projects/components/issue-actions-menu'
import { useOptimisticIssues } from '@/features/projects/issue-optimistic'
import {
  useProjectsViewList,
  ViewRowsBoundary,
} from '@/lib/views/use-projects-view-list'
import { useViewPhoneLoader } from '@/lib/views/use-view-phone-loader'
import {
  BOARD_PAGE_LIMIT,
  type ServedRows,
} from '@/lib/views/view-list-request'

import { useIssueHref } from './issue-href'
import { issuePhoneRow } from './issue-phone-row'
import { IssueRowMenus } from './issue-row-menu'
import { IssueSelectionFrame } from './issue-selection-frame'
import { IssuesBoardLayout } from './issues-board-layout'
import { useIssuesContext } from './issues-context'
import { IssuesListLayout } from './issues-list-layout'
import { IssuesTableLayout } from './issues-table-layout'
import type { IssuePage } from './load-issue-rows'
import { useGroupNames } from './use-issue-groups'

/**
 * The rows of an Issue list as its view draws them: a table, a condensed list
 * or a board, and two-line rows on a phone.
 */
export function IssuesListData({
  served,
  surface,
}: {
  served?: ServedRows<IssuePage>
  /** `page` on the Issues page, whose table runs to the edges of the window. */
  surface?: 'page'
}) {
  const view = useResourceViewContext()
  const compact = useIsCompact()
  if (view.needsRepair) return <ViewNeedsRepair />
  const board = view.layout === 'board'
  if (compact && !board) return <IssuesPhoneList served={served} />
  const fixedLimit = board ? BOARD_PAGE_LIMIT : undefined
  return (
    <ViewRowsBoundary
      fixedLimit={fixedLimit}
      fallback={<IssuesLoading surface={surface} />}
    >
      <IssueRows served={served} fixedLimit={fixedLimit} surface={surface} />
    </ViewRowsBoundary>
  )
}

function IssueRows({
  served,
  fixedLimit,
  surface,
}: {
  served?: ServedRows<IssuePage>
  fixedLimit?: number
  surface?: 'page'
}) {
  const { api } = useIssuesContext()
  const view = useResourceViewContext()
  const { state, retry, q, limit } = useProjectsViewList<IssuePage>(api, {
    served,
    fixedLimit,
  })
  const page = state.status === 'ready' ? state.data : null
  const issues = useOptimisticIssues(page?.data ?? NO_ISSUES)
  useGroupNames(issues)
  if (state.status === 'loading') return <IssuesLoading surface={surface} />
  const error = state.status === 'error' ? state : null
  const kind = chooseListState({
    error,
    count: issues.length,
    filtered: view.isFiltered || Boolean(q),
    online: isOnline(),
  })
  if (kind)
    return (
      <ListStateView
        kind={kind}
        error={error}
        onRetry={retry}
        onClearFilters={() => view.setFilter(undefined, { clearQ: true })}
      />
    )

  return (
    <>
      <IssueSelectionFrame issues={issues}>
        <IssueRowMenus>
          {view.layout === 'board' ? (
            <IssuesBoardLayout
              issues={issues}
              hasMore={page?.has_more ?? false}
            />
          ) : view.layout === 'list' ? (
            <IssuesListLayout issues={issues} />
          ) : (
            <IssuesTableLayout issues={issues} surface={surface} />
          )}
        </IssueRowMenus>
      </IssueSelectionFrame>
      {page && fixedLimit === undefined && issues.length > 0 ? (
        <DataTablePagination
          firstId={issues[0]?.id ?? null}
          lastId={issues.at(-1)?.id ?? null}
          hasMore={page.has_more}
          count={issues.length}
          limit={limit}
        />
      ) : null}
    </>
  )
}

const NO_ISSUES: Issue[] = []

function IssuesPhoneList({ served }: { served?: ServedRows<IssuePage> }) {
  const { api, reference, rowActions } = useIssuesContext()
  const hrefFor = useIssueHref()
  const phone = useViewPhoneLoader<Issue>(api, served)
  const [menuFor, setMenuFor] = useState<{ issue: Issue; opened: number }>()
  const definition = useMemo(
    () =>
      issuePhoneRow({
        userLabels: reference.userLabels,
        hrefFor,
        onMore: (issue) =>
          setMenuFor((last) => ({ issue, opened: (last?.opened ?? 0) + 1 })),
      }),
    [reference, hrefFor]
  )
  return (
    <>
      <PhoneListBody
        definition={definition}
        load={phone.load}
        resetKey={phone.resetKey}
        refreshKey={phone.refreshKey}
        filtered={phone.filtered}
        onClearFilters={phone.clearFilters}
      />
      {menuFor ? (
        // The row's sheet has closed, so its Issue's menu opens at the screen's edge.
        <div className="fixed inset-x-4 bottom-4 z-40 flex justify-end">
          <IssueActionsMenu
            key={menuFor.opened}
            issue={menuFor.issue}
            statuses={reference.statuses}
            projects={reference.projects}
            currentUserId={reference.currentUserId}
            actions={rowActions?.(menuFor.issue)}
            opensItself
          />
        </div>
      ) : null}
    </>
  )
}

/** The list's shape while its rows are read. */
function IssuesLoading({ surface }: { surface?: 'page' }) {
  const view = useResourceViewContext()
  const compact = useIsCompact()
  if (view.layout === 'board')
    return (
      <div role="status" aria-label="Loading board" className="flex gap-3">
        {[0, 1, 2, 3].map((column) => (
          <div
            key={column}
            className="flex w-72 flex-col gap-1.5 max-md:not-first:hidden max-md:first:w-full"
          >
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ))}
      </div>
    )
  if (compact) return <PhoneRecordListLoading />
  return (
    <>
      <div role="status" aria-label="Loading issues">
        <DataTableSkeleton
          resource={view.resource}
          columnIds={view.activeColumns}
          surface={view.layout === 'table' ? surface : undefined}
        />
      </div>
      <DataTablePagination pending />
    </>
  )
}

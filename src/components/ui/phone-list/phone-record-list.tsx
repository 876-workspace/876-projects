'use client'

import * as React from 'react'

import { Button } from '../components/button'
import { Skeleton } from '../components/skeleton'
import { MoreHorizontalIcon } from '../icons'
import { cn } from '../lib/utils'
import { PhoneRecordRow } from './phone-record-row'
import { PhoneRowActionSheet } from './phone-row-action-sheet'
import { SwipeRow, SwipeRowGroup, type SwipeAction } from './swipe-row'
import type { PhoneRowDefinition } from './types'

/** Distance below the viewport at which the next page starts to load (D07). */
export const PHONE_LIST_LOAD_MARGIN = '400px'

export function PhoneRecordListSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      data-slot="phone-record-list-skeleton"
      aria-hidden
      className="flex flex-col"
    >
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="flex min-h-14 flex-col justify-center gap-1.5 px-[var(--876-collection-inset,1.25rem)] py-2.5"
        >
          <div className="flex items-center justify-between gap-6">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-4 w-16" />
          </div>
          <div className="flex items-center justify-between gap-6">
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3 w-12" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** The phone list's loading state: eight skeleton rows. */
export function PhoneRecordListLoading({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      data-slot="phone-record-list"
      className={className}
    >
      <PhoneRecordListSkeleton />
    </div>
  )
}

function LoadMoreSentinel({
  onVisible,
  rootMargin = `0px 0px ${PHONE_LIST_LOAD_MARGIN} 0px`,
}: {
  onVisible: () => void
  rootMargin?: string
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const latest = React.useRef(onVisible)
  React.useLayoutEffect(() => {
    latest.current = onVisible
  })
  React.useEffect(() => {
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) latest.current()
      },
      { rootMargin }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [rootMargin])
  return <div ref={ref} data-slot="phone-record-list-sentinel" aria-hidden />
}

/**
 * A phone list page's rows (D04): two-line record rows with swipe actions,
 * scroll loading with a Load more button as the fallback, a row skeleton
 * while the first page loads, and the page's own empty state. It never pages
 * and never draws a table, so it is the whole list below `md`.
 */
export function PhoneRecordList<Row>({
  rows,
  definition,
  emptyState,
  loading = false,
  hasMore = false,
  loadingMore = false,
  loadMoreError,
  onLoadMore,
  className,
  swipe = true,
  rowClassName,
  loadMargin,
  loadMoreButton = 'always',
}: {
  rows: readonly Row[]
  definition: PhoneRowDefinition<Row>
  emptyState?: React.ReactNode
  loading?: boolean
  hasMore?: boolean
  loadingMore?: boolean
  loadMoreError?: string | null
  onLoadMore?: () => void
  className?: string
  /** Swipe actions and the long-press sheet; off for lists without actions. */
  swipe?: boolean
  /** Extra classes on each row's list item. */
  rowClassName?: string
  /** The sentinel's IntersectionObserver rootMargin. */
  loadMargin?: string
  /**
   * `always` (default): a Load more button under the rows while more remain.
   * `on-error`: scroll loading only, with a Load more button after a failure.
   */
  loadMoreButton?: 'always' | 'on-error'
}) {
  const [sheetRow, setSheetRow] = React.useState<Row | null>(null)
  const [sheetOpen, setSheetOpen] = React.useState(false)
  const openSheet = (row: Row) => {
    setSheetRow(row)
    setSheetOpen(true)
  }

  if (loading) return <PhoneRecordListLoading className={className} />

  if (rows.length === 0)
    return (
      <div
        data-slot="phone-record-list"
        className={cn('flex flex-col items-center pt-12', className)}
      >
        {emptyState}
      </div>
    )

  const sheetActions = sheetRow ? (definition.actions?.(sheetRow) ?? []) : []

  return (
    <div
      data-slot="phone-record-list"
      className={cn('w-full min-w-0', className)}
    >
      <SwipeRowGroup>
        <ul className="flex flex-col">
          {rows.map((row) => {
            const content = (
              <PhoneRecordRow
                row={row}
                definition={definition}
                onOpenActions={swipe ? () => openSheet(row) : undefined}
              />
            )
            const primary = definition
              .actions?.(row)
              .find((action) => action.swipe)
            const swipeActions: SwipeAction[] = [
              ...(primary
                ? [{ ...primary, tone: primary.tone ?? 'primary' }]
                : []),
              {
                label: 'More',
                icon: MoreHorizontalIcon,
                onSelect: () => openSheet(row),
              },
            ]
            return (
              <li
                key={definition.key(row)}
                // The separator starts where the text does: past the margin, and
                // past a 40px avatar and its 12px gap when the row has one.
                className={cn(
                  'relative after:absolute after:right-0 after:bottom-0 after:h-px after:bg-(--876-surface-border) last:after:hidden',
                  definition.leading?.(row)
                    ? 'after:left-[calc(var(--876-collection-inset,1.25rem)+3.25rem)]'
                    : 'after:left-[var(--876-collection-inset,1.25rem)]',
                  rowClassName
                )}
              >
                {swipe ? (
                  <SwipeRow actions={swipeActions}>{content}</SwipeRow>
                ) : (
                  content
                )}
              </li>
            )
          })}
        </ul>
      </SwipeRowGroup>
      {loadMoreError ? (
        <div
          role="alert"
          data-slot="phone-record-list-load-error"
          className="flex flex-col items-center gap-2 px-4 py-4 text-center text-sm"
        >
          <p className="text-muted-foreground">{loadMoreError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onLoadMore}
          >
            {loadMoreButton === 'on-error' ? 'Load more' : 'Try again'}
          </Button>
        </div>
      ) : hasMore && loadMoreButton === 'on-error' ? (
        <div
          data-slot="phone-record-list-more"
          className="flex justify-center px-4 py-4"
        >
          {onLoadMore && !loadingMore ? (
            <LoadMoreSentinel onVisible={onLoadMore} rootMargin={loadMargin} />
          ) : null}
          {loadingMore ? (
            <span role="status" className="text-muted-foreground text-sm">
              Loading…
            </span>
          ) : null}
        </div>
      ) : hasMore ? (
        <div className="flex justify-center px-4 py-4">
          {onLoadMore && !loadingMore ? (
            <LoadMoreSentinel onVisible={onLoadMore} rootMargin={loadMargin} />
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loadingMore}
            onClick={onLoadMore}
          >
            {loadingMore ? 'Loading…' : 'Load more'}
          </Button>
        </div>
      ) : null}
      {sheetRow ? (
        <PhoneRowActionSheet
          open={sheetOpen}
          onOpenChange={setSheetOpen}
          title={definition.primary(sheetRow)}
          href={definition.href?.(sheetRow)}
          actions={sheetActions}
        />
      ) : null}
    </div>
  )
}

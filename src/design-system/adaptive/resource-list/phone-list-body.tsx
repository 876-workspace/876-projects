'use client'

import * as React from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  PhoneRecordList,
  PhoneRecordListLoading,
  usePhoneListPages,
  type PhoneRowDefinition,
} from '@/components/ui/phone-list'
import { useScopedRecordHref } from '@/components/ui/views/record-collection-navigation'

import { ListStateView } from './list-state-view'
import { chooseListState, isOnline } from './list-state'
import { usePublishListFooter } from './resource-list-context'
import type { ResourceListLoad } from './types'
import {
  listRestoreKey,
  readListRestore,
  saveListRestore,
} from './use-list-restore'

/** The next page starts loading this far before the end of the rows. */
export const PHONE_LIST_ROOT_MARGIN = '600px 0px'

const identity = <Row,>(row: Row) => row

/**
 * The compact body of a resource list (D12): Invoice's phone rows over
 * scroll loading, no pager and no table. Opening a row keeps the rows and
 * the scroll position, and coming back within ten minutes restores both.
 */
export function PhoneListBody<Row extends { id: string }>({
  definition,
  load,
  resetKey,
  refreshKey,
  filtered = false,
  onClearFilters,
  withRows,
}: {
  definition: PhoneRowDefinition<Row>
  load: ResourceListLoad<Row>
  /** Changes with the view, filter, search and sort; starts the list over. */
  resetKey: string
  /** Changes when newer rows may exist; reads the shown rows again in place. */
  refreshKey?: string
  filtered?: boolean
  onClearFilters?: () => void
  /** Draws the rows with more around them, or with newer copies of them. */
  withRows?: (
    rows: Row[],
    draw: (rows: Row[]) => React.ReactNode
  ) => React.ReactNode
}) {
  // Inside a RecordCollectionScope, row links keep the collection (prev and
  // next on the record), as the desktop rows do.
  const hrefFor = useScopedRecordHref()
  const scoped = React.useMemo<PhoneRowDefinition<Row>>(() => {
    const href = definition.href
    return href
      ? {
          ...definition,
          href: (row) => {
            const target = href(row)
            return target && hrefFor(target)
          },
        }
      : definition
  }, [definition, hrefFor])
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const restoreKey = listRestoreKey(pathname, search)
  // Read once: a list restored on back starts from its kept rows.
  const [restored] = React.useState(() => readListRestore<Row>(restoreKey))
  const pages = usePhoneListPages<Row, Row>({
    load,
    toRow: identity,
    resetKey,
    initial: restored
      ? { rows: restored.rows, hasMore: restored.hasMore }
      : undefined,
  })

  const { refresh } = pages
  const seen = React.useRef({ refreshKey, resetKey })
  React.useEffect(() => {
    const before = seen.current
    seen.current = { refreshKey, resetKey }
    // A new query reads its own rows.
    if (before.resetKey === resetKey && before.refreshKey !== refreshKey)
      refresh()
  }, [refresh, refreshKey, resetKey])

  React.useLayoutEffect(() => {
    if (!restored) return
    // After the first paint, when the rows have their height.
    const frame = requestAnimationFrame(() =>
      window.scrollTo({ top: restored.scrollY })
    )
    return () => cancelAnimationFrame(frame)
  }, [restored])

  const latest = React.useRef({ pages, restoreKey })
  React.useLayoutEffect(() => {
    latest.current = { pages, restoreKey }
  })
  const keepForBack = React.useCallback((event: React.MouseEvent) => {
    const target = event.target as Element | null
    if (!target?.closest('[data-slot="phone-record-row"]')) return
    const { pages: current, restoreKey: key } = latest.current
    saveListRestore(key, {
      rows: current.rows,
      hasMore: current.hasMore,
      scrollY: window.scrollY,
    })
  }, [])

  usePublishListFooter(
    pages.pending || pages.error
      ? null
      : { mode: 'phone', loaded: pages.rows.length, hasMore: pages.hasMore }
  )

  const state = pages.pending
    ? null
    : chooseListState({
        error: pages.error,
        count: pages.rows.length,
        filtered,
        online: isOnline(),
      })

  const draw = (rows: Row[]) => (
    <PhoneRecordList
      rows={rows}
      definition={scoped}
      swipe={Boolean(definition.actions)}
      rowClassName="ds-list-row"
      hasMore={pages.hasMore}
      loadingMore={pages.loadingMore}
      loadMoreError={pages.loadMoreError?.message ?? null}
      onLoadMore={pages.loadMore}
      loadMargin={PHONE_LIST_ROOT_MARGIN}
      loadMoreButton="on-error"
    />
  )

  return (
    <div
      data-slot="resource-list-phone"
      className="ds-resource-list-phone"
      onClickCapture={keepForBack}
    >
      {pages.pending ? (
        <PhoneRecordListLoading />
      ) : state ? (
        <ListStateView
          kind={state}
          error={pages.error}
          onRetry={pages.retry}
          onClearFilters={onClearFilters}
        />
      ) : (
        (withRows?.(pages.rows, draw) ?? draw(pages.rows))
      )}
    </div>
  )
}

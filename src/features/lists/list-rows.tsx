'use client'

import { useMemo } from 'react'

import {
  PhoneRecordListLoading,
  type PhoneRowDefinition,
} from '@/components/ui/phone-list'
import { useIsCompact } from '@/design-system/adaptive/environment/use-size-class'
import {
  chooseListState,
  isOnline,
} from '@/design-system/adaptive/resource-list/list-state'
import { ListStateView } from '@/design-system/adaptive/resource-list/list-state-view'
import { PhoneListBody } from '@/design-system/adaptive/resource-list/phone-list-body'
import { usePublishListFooter } from '@/design-system/adaptive/resource-list/resource-list-context'
import { Card } from '@/design-system/data/card'
import { DataTable } from '@/design-system/data/data-table'
import { DataTableSkeleton } from '@/design-system/data/data-table-skeleton'
import { viewTableProps } from '@/design-system/data/table-view'
import { useResourceViewContext, ViewNeedsRepair } from '@/design-system/views'
import {
  useProjectsViewList,
  ViewRowsBoundary,
} from '@/lib/views/use-projects-view-list'
import { useViewPhoneLoader } from '@/lib/views/use-view-phone-loader'
import type { ServedRows } from '@/lib/views/view-list-request'

import { useListContext } from './list-context'
import { ListRowMenu, phoneRowActions } from './list-row-menu'
import type { ListDefinition, ListPage, ListRowAction } from './list-types'

type RowsProps<Row extends { id: string }> = {
  definition: ListDefinition<Row>
  served?: ServedRows<ListPage<Row>>
}

/**
 * The rows of a planning list as its view draws them: a table or the list's
 * own layout, and two-line rows on a phone.
 */
export function ListRowsData<Row extends { id: string }>(
  props: RowsProps<Row>
) {
  const view = useResourceViewContext()
  const compact = useIsCompact()
  if (view.needsRepair) return <ViewNeedsRepair />
  if (compact) return <PhoneRows {...props} />
  return (
    <ViewRowsBoundary fallback={<RowsLoading />}>
      <Rows {...props} />
    </ViewRowsBoundary>
  )
}

function Rows<Row extends { id: string }>({
  definition,
  served,
}: RowsProps<Row>) {
  const { api, people, avatars } = useListContext()
  const view = useResourceViewContext()
  const { state, retry, q, limit } = useProjectsViewList<ListPage<Row>>(api, {
    served,
  })
  const page = state.status === 'ready' ? state.data : null
  const rows = page?.data ?? []
  usePublishListFooter(
    page
      ? {
          mode: 'pager',
          firstId: rows[0]?.id ?? null,
          lastId: rows.at(-1)?.id ?? null,
          hasMore: page.has_more,
          count: rows.length,
          limit,
        }
      : null
  )

  if (state.status === 'loading') return <RowsLoading />
  const error = state.status === 'error' ? state : null
  const kind = chooseListState({
    error,
    count: rows.length,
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
  const Layout = definition.layouts?.[view.layout]
  return Layout ? (
    <Layout rows={rows} people={people} avatars={avatars} />
  ) : (
    <TableLayout definition={definition} rows={rows} />
  )
}

/** The row's phone design, with the list's own link and actions. */
function usePhoneRow<Row extends { id: string }>(
  definition: ListDefinition<Row>
) {
  const { people, avatars } = useListContext()
  return useMemo<PhoneRowDefinition<Row>>(() => {
    const { rowActions, href } = definition
    return {
      key: ({ id }) => id,
      href,
      chevron: Boolean(href),
      ...(rowActions
        ? { actions: (item) => phoneRowActions(rowActions(item)) }
        : {}),
      ...definition.phoneRow({ people, avatars }),
    }
  }, [definition, people, avatars])
}

const actionsColumn = <Row extends { id: string }>(
  rowActions: (row: Row) => ListRowAction[]
) => ({
  id: 'actions',
  size: 48,
  enableSorting: false,
  // Read by one stable cell, so an open menu stays open on a new render.
  meta: { cellClassName: 'px-1 text-right', rowActions },
  header: ActionsHeader,
  cell: ActionsCell,
})

const ActionsHeader = () => <span className="sr-only">Actions</span>

function ActionsCell({
  row,
  column,
}: {
  row: { original: unknown }
  column: { columnDef: { meta?: unknown } }
}) {
  const { rowActions } = column.columnDef.meta as {
    rowActions: (row: unknown) => ListRowAction[]
  }
  return <ListRowMenu actions={rowActions(row.original)} />
}

function TableLayout<Row extends { id: string }>({
  definition,
  rows,
}: {
  definition: ListDefinition<Row>
  rows: Row[]
}) {
  const { people, avatars } = useListContext()
  const view = useResourceViewContext()
  const { groupValue, groupLabel, href, rowActions } = definition
  const context = useMemo(() => ({ people, avatars }), [people, avatars])
  const cells = useMemo(
    () => definition.columns(context),
    [definition, context]
  )
  const phoneRow = usePhoneRow(definition)
  const { columns, ...table } = viewTableProps(view, cells, {
    rows,
    groupValue,
    groupLabel: (row, field) =>
      groupLabel?.(row, field, context) ??
      view.relationLabels[field]?.[groupValue?.(row, field) ?? ''],
  })
  return (
    <Card className="px-card">
      <DataTable
        {...table}
        columns={rowActions ? [...columns, actionsColumn(rowActions)] : columns}
        data={rows}
        caption={view.resource.label}
        phoneRow={phoneRow}
        getRowHref={href}
      />
    </Card>
  )
}

function PhoneRows<Row extends { id: string }>({
  definition,
  served,
}: RowsProps<Row>) {
  const { api } = useListContext()
  const phone = useViewPhoneLoader<Row>(api, served)
  const row = usePhoneRow(definition)
  return (
    <PhoneListBody
      definition={row}
      load={phone.load}
      resetKey={phone.resetKey}
      refreshKey={phone.refreshKey}
      filtered={phone.filtered}
      onClearFilters={phone.clearFilters}
    />
  )
}

/** The list's shape while its rows are read. */
function RowsLoading() {
  const view = useResourceViewContext()
  if (useIsCompact()) return <PhoneRecordListLoading />
  return (
    <div
      role="status"
      aria-label={`Loading ${view.resource.label.toLowerCase()}`}
    >
      <DataTableSkeleton
        resource={view.resource}
        columnIds={view.activeColumns}
      />
    </div>
  )
}

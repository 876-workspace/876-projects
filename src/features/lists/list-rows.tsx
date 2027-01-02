'use client'

import { useMemo, type ReactNode } from 'react'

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
import { Card } from '@/design-system/data/card'
import { DataTable } from '@/design-system/data/data-table'
import { DataTablePagination } from '@/design-system/data/data-table-pagination'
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
import { RecordLinks, useRecordLink } from './record-link'
import { LiveRows } from './live-rows'
import type {
  ListDefinition,
  ListFooter,
  ListPage,
  ListRowAction,
} from './list-types'

type RowsProps<Row extends { id: string }> = {
  definition: ListDefinition<Row>
  served?: ServedRows<ListPage<Row>>
  /** `page` on a list page, whose table runs to the edges of the window. */
  surface?: 'page'
}

/**
 * The rows of a list as its view draws them: a table or the list's
 * own layout, and two-line rows on a phone.
 */
export function ListRowsData<Row extends { id: string }>(
  props: RowsProps<Row>
) {
  const view = useResourceViewContext()
  const compact = useIsCompact()
  if (view.needsRepair) return <ViewNeedsRepair />
  const rows = compact ? (
    <PhoneRows {...props} />
  ) : (
    <ViewRowsBoundary fallback={<RowsLoading surface={props.surface} />}>
      <Rows {...props} />
    </ViewRowsBoundary>
  )
  const { recordPath } = props.definition
  return recordPath ? (
    <RecordLinks basePath={recordPath}>{rows}</RecordLinks>
  ) : (
    rows
  )
}

function Rows<Row extends { id: string }>({
  definition,
  served,
  surface,
}: RowsProps<Row>) {
  const { api, people, avatars } = useListContext()
  const view = useResourceViewContext()
  const { state, retry, q, limit } = useProjectsViewList<ListPage<Row>>(api, {
    served,
  })
  const page = state.status === 'ready' ? state.data : null
  const rows = page?.data ?? []

  if (state.status === 'loading') return <RowsLoading surface={surface} />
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
  return (
    <>
      {Layout ? (
        <Layout rows={rows} people={people} avatars={avatars} />
      ) : (
        <CurrentRows definition={definition} rows={rows}>
          {(current) => (
            <TableLayout
              definition={definition}
              rows={current}
              totals={page?.totals}
              surface={surface}
            />
          )}
        </CurrentRows>
      )}
      {page && rows.length > 0 ? (
        <DataTablePagination
          firstId={rows[0]?.id ?? null}
          lastId={rows.at(-1)?.id ?? null}
          hasMore={page.has_more}
          count={rows.length}
          limit={limit}
        />
      ) : null}
    </>
  )
}

/** The rows as they are now, in the order they were read. */
function CurrentRows<Row extends { id: string }>({
  definition: { isLive },
  rows,
  children,
}: {
  definition: ListDefinition<Row>
  rows: Row[]
  children: (rows: Row[]) => ReactNode
}) {
  const { api } = useListContext()
  return isLive ? (
    <LiveRows api={api} rows={rows} isLive={isLive}>
      {children}
    </LiveRows>
  ) : (
    children(rows)
  )
}

/** The row's phone design, with the list's own link and actions. */
function usePhoneRow<Row extends { id: string }>(
  definition: ListDefinition<Row>
) {
  const { people, avatars } = useListContext()
  const linkTo = useRecordLink()
  return useMemo<PhoneRowDefinition<Row>>(() => {
    const { rowActions, href: own } = definition
    const href = own && rowHref(own, linkTo)
    return {
      key: ({ id }) => id,
      href,
      chevron: Boolean(href),
      ...(rowActions
        ? { actions: (item) => phoneRowActions(rowActions(item)) }
        : {}),
      ...definition.phoneRow({ people, avatars }),
    }
  }, [definition, people, avatars, linkTo])
}

const rowHref =
  <Row,>(
    href: (row: Row) => string | undefined,
    linkTo: (href: string) => string
  ) =>
  (row: Row) => {
    const own = href(row)
    return own === undefined ? own : linkTo(own)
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
  totals,
  surface,
}: {
  definition: ListDefinition<Row>
  rows: Row[]
  totals: ListPage<Row>['totals']
  surface?: 'page'
}) {
  const { people, avatars } = useListContext()
  const view = useResourceViewContext()
  const { groupValue, groupLabel, href, rowActions } = definition
  const linkTo = useRecordLink()
  const context = useMemo(() => ({ people, avatars }), [people, avatars])
  const cells = useMemo(
    () => definition.columns(context),
    [definition, context]
  )
  const phoneRow = usePhoneRow(definition)
  const footer = definition.footer?.(rows, totals)
  const { columns, ...table } = viewTableProps(view, cells, {
    rows,
    groupValue,
    groupLabel: (row, field) =>
      groupLabel?.(row, field, context) ??
      view.relationLabels[field]?.[groupValue?.(row, field) ?? ''],
    totals: footer?.totals,
  })
  return (
    <Card
      className="px-card"
      data-list-surface={surface === 'page' ? '' : undefined}
    >
      <DataTable
        {...table}
        columns={rowActions ? [...columns, actionsColumn(rowActions)] : columns}
        data={rows}
        caption={view.resource.label}
        phoneRow={phoneRow}
        getRowHref={href && rowHref(href, linkTo)}
        bulkActions={definition.bulkActions}
        showFooter={footer !== undefined}
        footerSummary={footer?.summary}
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
      withRows={(rows, draw) => (
        <CurrentRows definition={definition} rows={rows}>
          {(current) => (
            <>
              {draw(current)}
              {definition.footer ? (
                <PhoneFooter {...definition.footer(current, phone.totals)} />
              ) : null}
            </>
          )}
        </CurrentRows>
      )}
    />
  )
}

const PhoneFooter = ({ summary, totals }: ListFooter) => (
  <p className="border-divider text-caption text-fg-muted px-card flex flex-wrap items-center gap-x-3 gap-y-1 border-t py-2 tabular-nums">
    <span className="mr-auto">{summary}</span>
    {Object.entries(totals).map(([column, total]) => (
      <span key={column}>{total}</span>
    ))}
  </p>
)

/** The list's shape while its rows are read. */
function RowsLoading({ surface }: { surface?: 'page' }) {
  const view = useResourceViewContext()
  if (useIsCompact()) return <PhoneRecordListLoading />
  return (
    <>
      <div
        role="status"
        aria-label={`Loading ${view.resource.label.toLowerCase()}`}
      >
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

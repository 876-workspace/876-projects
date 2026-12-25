'use client'

import * as React from 'react'
import type {
  LegacyColumn,
  LegacyColumnDef,
} from '@tanstack/react-table/legacy'
import type { RowData } from '@tanstack/react-table'

import {
  buildDataTableGroups,
  type GroupBucketInput,
} from '@/components/ui/views/filter-utils'
import type { ResourceViewController } from '@/components/ui/views/use-resource-view'

import type { DataTableColumnMeta, DataTableProps } from './data-table'
import {
  DataTableColumnHeader,
  type ViewColumnActions,
} from './data-table-column-header'
import { DataTableSettings } from './data-table-settings'
import {
  reorderColumns,
  type DataTableColumnControls,
} from './data-table-widths'

/** One field of a list: how its cell reads. Label, order and menu come from the view. */
export type ViewTableColumn<Row extends RowData> = {
  cell: (row: Row) => React.ReactNode
  /** Small icon before the header label. */
  icon?: React.ReactNode
  cellClassName?: string
}

type ViewTableOptions<Row extends RowData> = {
  /** Adds Export CSV to the table's settings. */
  onExport?: () => void
  /** Rows of the page and how to read the group field, for a grouped view. */
  rows: readonly Row[]
  groupValue?: (
    row: Row,
    field: string
  ) => ReturnType<GroupBucketInput<Row>['getValue']>
  /** The name of the group a row is in, for a field without fixed options. */
  groupLabel?: (row: Row, field: string) => string | undefined
  /** What a column adds up to, by column ID, for a table with a footer. */
  totals?: Readonly<Record<string, React.ReactNode>>
}

type ViewTableProps<Row extends RowData> = Pick<
  DataTableProps<Row>,
  | 'columns'
  | 'columnControls'
  | 'tableSettings'
  | 'sortingMode'
  | 'sorting'
  | 'density'
  | 'wrapText'
  | 'groups'
  | 'collapsedGroups'
  | 'onToggleGroupCollapse'
>

/**
 * The `DataTable` properties of a list that runs on a view: its visible columns
 * with their menus, widths and pins, the server's sort and groups, and the
 * settings gear.
 *
 * ```tsx
 * <DataTable {...viewTableProps(view, issueColumns, { rows })} data={rows} />
 * ```
 */
export function viewTableProps<Row extends RowData>(
  view: ResourceViewController,
  cells: Readonly<Record<string, ViewTableColumn<Row>>>,
  { rows, groupValue, groupLabel, totals, onExport }: ViewTableOptions<Row>
): ViewTableProps<Row> {
  const { resource } = view
  const controls: DataTableColumnControls = {
    order: view.activeColumns.filter((id) => Object.hasOwn(cells, id)),
    widths: view.columnWidths,
    pinned: view.pinnedColumns,
    onWidthsChange: view.setColumnWidths,
    onOrderChange: view.setColumns,
  }
  const sortOf = (field: string | undefined) =>
    view.activeSort.find((item) => item.field === field)
  const groupField = view.activeGroupBy
    ? resource.fieldsById[view.activeGroupBy]
    : undefined

  return {
    columns: controls.order.map((id) =>
      viewColumn(view, controls, id, cells[id]!, totals?.[id])
    ),
    columnControls: controls,
    tableSettings: <DataTableSettings view={view} onExport={onExport} />,
    sortingMode: 'server',
    sorting: controls.order.flatMap((id) => {
      const sort = sortOf(resource.columnsById[id]?.field)
      return sort ? [{ id, desc: sort.direction === 'desc' }] : []
    }),
    density: view.density,
    wrapText: view.wrapText,
    ...(groupField && groupValue
      ? {
          groups: buildDataTableGroups({
            rows,
            field: groupField,
            groupCounts: view.groupCounts,
            getValue: (row) => groupValue(row, groupField.id),
            getLabel: (row) => groupLabel?.(row, groupField.id),
          }).map(({ valueLabel, icon: badge, ...group }) => ({
            ...group,
            label: valueLabel,
            badge,
          })),
          collapsedGroups: view.collapsedGroups,
          onToggleGroupCollapse: view.toggleGroupCollapse,
        }
      : {}),
  }
}

/** What a view column's stable header and cell components read. */
type ViewColumnMeta<Row> = DataTableColumnMeta & {
  icon?: React.ReactNode
  actions: ViewColumnActions
  render: (row: Row) => React.ReactNode
  total?: React.ReactNode
}

/**
 * One header and one cell component for every view column. A function made on
 * each render would be a new component each time, which closes an open menu and
 * drops the focus.
 */
function ViewHeaderCell<Row extends RowData>({
  column,
}: {
  column: LegacyColumn<Row, unknown>
}) {
  const meta = column.columnDef.meta as ViewColumnMeta<Row>
  return (
    <DataTableColumnHeader
      column={column}
      title={meta.label ?? column.id}
      icon={meta.icon}
      align={meta.align}
      view={meta.actions}
    />
  )
}

function ViewBodyCell<Row extends RowData>({
  column,
  row,
}: {
  column: LegacyColumn<Row, unknown>
  row: { original: Row }
}) {
  return (column.columnDef.meta as ViewColumnMeta<Row>).render(row.original)
}

const ViewFooterCell = <Row extends RowData>({
  column,
}: {
  column: LegacyColumn<Row, unknown>
}) => (column.columnDef.meta as ViewColumnMeta<Row>).total

function viewColumn<Row extends RowData>(
  view: ResourceViewController,
  controls: DataTableColumnControls,
  id: string,
  { cell, icon, cellClassName }: ViewTableColumn<Row>,
  total: React.ReactNode
): LegacyColumnDef<Row, unknown> {
  const definition = view.resource.columnsById[id]
  const actions = columnActions(view, controls, id)
  const meta: ViewColumnMeta<Row> = {
    label: definition?.label ?? id,
    align: definition?.align,
    grow: definition?.grow,
    cellClassName,
    icon,
    actions,
    render: cell,
    total,
  }
  return {
    id,
    size: definition?.width,
    enableSorting: Boolean(actions.onSort),
    meta,
    header: ViewHeaderCell,
    cell: ViewBodyCell,
    ...(total ? { footer: ViewFooterCell } : {}),
  }
}

/** What the column's menu may do, from the resource and the view's state. */
function columnActions(
  view: ResourceViewController,
  controls: DataTableColumnControls,
  id: string
): ViewColumnActions {
  const { resource } = view
  const definition = resource.columnsById[id]
  const field = definition?.field
  const sort = view.activeSort.find((item) => item.field === field)
  const pinned = controls.pinned.includes(id)
  // Neighbours in the same part: a move never changes what is pinned.
  const part = controls.order.filter(
    (other) => controls.pinned.includes(other) === pinned
  )
  const moveTo = (step: -1 | 1) => {
    const target = part[part.indexOf(id) + step]
    const order = target ? reorderColumns(controls, id, target) : null
    return order ? () => controls.onOrderChange(order) : undefined
  }
  return {
    sorted: sort?.direction ?? false,
    onSort:
      field && resource.capabilities.sort && resource.sortableSet.has(field)
        ? (direction) => view.setColumnSort(field, direction)
        : undefined,
    onClearSort: sort
      ? () => view.setSort(view.activeSort.filter((item) => item !== sort))
      : undefined,
    onFilter:
      field &&
      resource.capabilities.filter &&
      resource.fieldsById[field]?.filterable
        ? () => view.openFilterPanel('edit', undefined, field)
        : undefined,
    onGroup:
      field &&
      resource.capabilities.grouping &&
      resource.fieldsById[field]?.groupable
        ? () => view.setGroupBy(field)
        : undefined,
    pinned,
    onTogglePin: () => view.toggleColumnPin(id),
    onMoveLeft: moveTo(-1),
    onMoveRight: moveTo(1),
    // The last visible field stays, or there would be no table to show it in.
    onHide:
      definition?.hideable === false || controls.order.length <= 1
        ? undefined
        : () => view.hideColumn(id),
  }
}

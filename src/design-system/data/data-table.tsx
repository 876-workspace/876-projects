'use client'

import * as React from 'react'
import {
  type LegacyColumnDef,
  type LegacyReactTable,
  getCoreRowModel,
  getSortedRowModel,
  useLegacyTable,
} from '@tanstack/react-table/legacy'
import {
  flexRender,
  type OnChangeFn,
  type RowSelectionState,
  type SortingState,
  type ColumnVisibilityState,
  type RowData,
} from '@tanstack/react-table'

import { cn } from '@/lib/utils'
import { ChevronDown, ChevronRight } from '@/components/ui/icons'
import {
  PhoneRecordList,
  type PhoneRowDefinition,
} from '@/components/ui/phone-list'
import { RecordTableRow } from '@/components/patterns/record-table-row'
import { useIsCompact } from '@/design-system/adaptive/environment/use-size-class'
import { Checkbox } from '@/design-system/forms/checkbox'
import {
  DataTableActionBar,
  type DataTableBulkAction,
} from './data-table-action-bar'
import {
  InferredPhoneRow,
  type DataTableMobileRole,
} from './data-table-phone-rows'
import {
  RESIZE_STEP,
  SELECT_COLUMN_WIDTH,
  SETTINGS_COLUMN_WIDTH,
  displayOrder,
  reorderColumns,
  useColumnWidths,
  type DataTableColumnControls,
} from './data-table-widths'
import type { TableDensity } from './table-density'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from './table'

export type DataTableColumnMeta = {
  /** Plain column name, for the resize handle. */
  label?: string
  /** Place in a guessed phone row; not read when the table has `phoneRow`. */
  mobile?: DataTableMobileRole
  align?: 'left' | 'right'
  headerClassName?: string
  cellClassName?: string
  footerClassName?: string
}

export type DataTableGroup<TData> = {
  key: string
  /** The group's value, such as "In progress". */
  label: string
  /** The grouped field, such as "Status". */
  fieldLabel?: string
  /** Records in this group on every page, from the server. */
  count?: number
  badge?: React.ReactNode
  /** The rows of this page that belong to the group. */
  rows: readonly TData[]
}

interface DataTableProps<TData extends RowData> {
  columns: LegacyColumnDef<TData, unknown>[]
  data: TData[]
  getRowId?: (row: TData, index: number) => string
  /** Screen-reader caption for the table. */
  caption?: string
  emptyState?: React.ReactNode
  className?: string
  rowClassName?: string | ((row: TData) => string)

  /** Card heading, on the left of the title row. Used with `card`. */
  title?: React.ReactNode
  /**
   * Toolbar content. Inside a `card` it sits on the title row, to the right of
   * `title`; without one it renders above the table.
   */
  toolbar?: React.ReactNode
  /** Pagination rendered below the surface, such as `DataTablePagination`. */
  pagination?: React.ReactNode
  /**
   * Hold the title row, toolbar and table in one card. Leave it off when the
   * caller already supplies the card.
   */
  card?: boolean

  onRowClick?: (row: TData) => void
  /** The record's page. The row then opens it by click, Enter and new tab. */
  getRowHref?: (row: TData) => string | undefined
  onRowContextMenu?: (row: TData, event: React.MouseEvent<HTMLElement>) => void
  onRowFocus?: (row: TData) => void
  getRowProps?: (
    row: TData
  ) => React.HTMLAttributes<HTMLTableRowElement> &
    Record<`data-${string}`, string | undefined>
  /**
   * The record's phone row. On compact the table gives way to one two-line
   * row per record, built from this definition.
   */
  phoneRow?: PhoneRowDefinition<TData>
  /**
   * `'scroll'` keeps the table on a phone, scrolling sideways with its first
   * column fixed, for tables whose columns are data. Phase 10 removes it with
   * the guessed phone rows.
   */
  phoneLayout?: 'rows' | 'scroll'

  /**
   * `'client'` sorts the given rows in the browser, for complete, unpaged data
   * only. `'server'` keeps their order and reports header clicks.
   */
  sortingMode?: 'client' | 'server'
  sorting?: SortingState
  onSortingChange?: (sorting: SortingState) => void

  columnVisibility?: ColumnVisibilityState
  /** Order, widths and pinned columns, controlled. Adds drag and resize. */
  columnControls?: DataTableColumnControls
  /** The settings gear, at the right end of the header row. */
  tableSettings?: React.ReactNode
  /** Row height: comfortable by default, compact as an option. */
  density?: TableDensity
  /** Long text goes onto more lines instead of being cut. */
  wrapText?: boolean

  /** Sections with a header row each. Their rows replace `data`. */
  groups?: readonly DataTableGroup<TData>[]
  collapsedGroups?: readonly string[]
  /** Makes the section headers buttons that show and hide their rows. */
  onToggleGroupCollapse?: (groupKey: string) => void

  /**
   * Actions for the selected rows, in a floating bar. Passing any adds the
   * checkbox column.
   */
  bulkActions?: readonly DataTableBulkAction<TData>[]
  /**
   * Names the list's query. A new value clears the selection; the same query
   * read again keeps it.
   */
  selectionKey?: string
  /** Adds the checkbox column without `bulkActions`. */
  enableRowSelection?: boolean
  /** Controlled selection by row id. */
  rowSelection?: RowSelectionState
  onRowSelectionStateChange?: OnChangeFn<RowSelectionState>

  /** Render the summary row under the table. */
  showFooter?: boolean
  /** Leading summary text, such as "21 runs on this page". */
  footerSummary?: React.ReactNode
  /** Summary metrics under a guessed phone list. */
  phoneFooterMetrics?: React.ReactNode

  /**
   * The dense spreadsheet look with its row numbers. Only Issues (until
   * Phase 6) and Runs (until Phase 8) use it.
   */
  variant?: 'default' | 'grid'
  numberedRows?: boolean
}

const EMPTY_SELECTION: RowSelectionState = {}
const EDGE_COLUMNS = new Set(['select', 'rowNumber'])
/** Presses on these inside a row are theirs, not the row's. */
const INTERACTIVE =
  'a,button,input,select,textarea,label,summary,[role="button"],[role="menuitem"],[role="checkbox"]'

const GRID = {
  row: 'bg-panel hover:bg-hover data-[state=selected]:bg-accent-soft transition-colors',
  cell: 'border-divider text-small text-fg h-10 border-r border-b px-2.5 align-middle whitespace-nowrap last:border-r-0',
  head: 'border-line bg-panel text-caption text-fg-muted h-9 border-r border-b px-2.5 font-medium whitespace-nowrap last:border-r-0',
  header: 'bg-panel sticky top-0 z-10 shadow-[0_1px_0_0_var(--console-border)]',
  footer:
    'bg-panel sticky bottom-0 z-10 shadow-[0_-1px_0_0_var(--console-border)]',
}

const metaOf = (column: { columnDef: { meta?: unknown } }) =>
  column.columnDef.meta as DataTableColumnMeta | undefined

function recordRowId<TData extends RowData>(row: TData, index: number): string {
  return 'id' in row &&
    (typeof row.id === 'string' || typeof row.id === 'number')
    ? String(row.id)
    : String(index)
}

/** A cell with nothing to say: an empty accessor value or a dash. */
function isEmptyValue(cell: {
  column: { accessorFn?: unknown }
  getValue: () => unknown
}): boolean {
  if (!cell.column.accessorFn) return false
  try {
    const value = cell.getValue()
    return (
      value === null || value === undefined || value === '' || value === '—'
    )
  } catch {
    return false
  }
}

function selectionColumn<TData extends RowData>() {
  return {
    id: 'select',
    enableSorting: false,
    enableHiding: false,
    size: SELECT_COLUMN_WIDTH,
    meta: {
      headerClassName: 'w-9 px-2 text-center',
      cellClassName: 'w-9 px-2 text-center',
    } satisfies DataTableColumnMeta,
    header: ({ table }: { table: LegacyReactTable<TData> }) => {
      const allSelected = table.getIsAllPageRowsSelected()
      return (
        <Checkbox
          checked={allSelected}
          indeterminate={!allSelected && table.getIsSomePageRowsSelected()}
          onCheckedChange={(checked) =>
            table.toggleAllPageRowsSelected(Boolean(checked))
          }
          aria-label="Select all"
        />
      )
    },
    cell: ({
      row,
      table,
    }: {
      table: LegacyReactTable<TData>
      row: {
        getIsSelected: () => boolean
        getCanSelect: () => boolean
        toggleSelected: (value?: boolean) => void
      }
    }) => (
      <Checkbox
        // Quiet until a row is selected, then every box shows.
        className={cn(
          'transition-opacity [@media(hover:none)]:opacity-100',
          !table.getIsSomeRowsSelected() &&
            !table.getIsAllRowsSelected() &&
            'opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100'
        )}
        checked={row.getIsSelected()}
        disabled={!row.getCanSelect()}
        onClick={(event) => event.stopPropagation()}
        onCheckedChange={(checked) => row.toggleSelected(Boolean(checked))}
        aria-label="Select row"
      />
    ),
  } as unknown as LegacyColumnDef<TData, unknown>
}

function rowNumberColumn<TData extends RowData>() {
  return {
    id: 'rowNumber',
    enableSorting: false,
    enableHiding: false,
    size: 42,
    meta: {
      headerClassName: 'w-10 px-2 text-right',
      cellClassName: 'w-10 px-2 text-right text-caption text-fg-faint',
    } satisfies DataTableColumnMeta,
    header: () => (
      <span aria-label="Row number" className="text-fg-faint font-mono">
        #
      </span>
    ),
  } as unknown as LegacyColumnDef<TData, unknown>
}

/**
 * The one table for lists of records. Give it columns and rows; a list that
 * runs on a view adds `viewTableProps(view, …)`, which brings the column menus,
 * settings, widths, pins, server sort and groups.
 */
function DataTable<TData extends RowData>({
  columns,
  data,
  getRowId = recordRowId,
  caption,
  emptyState,
  className,
  rowClassName,
  title,
  toolbar,
  pagination,
  card = false,
  onRowClick,
  getRowHref,
  onRowContextMenu,
  onRowFocus,
  getRowProps,
  phoneRow,
  phoneLayout = 'rows',
  sortingMode = 'client',
  sorting: controlledSorting,
  onSortingChange,
  columnVisibility,
  columnControls,
  tableSettings,
  density: densityProp = 'comfortable',
  wrapText = false,
  groups,
  collapsedGroups,
  onToggleGroupCollapse,
  bulkActions,
  selectionKey = '',
  enableRowSelection = false,
  rowSelection: controlledSelection,
  onRowSelectionStateChange,
  showFooter = false,
  footerSummary,
  phoneFooterMetrics,
  variant = 'default',
  numberedRows = false,
}: DataTableProps<TData>) {
  const isGrid = variant === 'grid'
  const density = isGrid ? 'compact' : densityProp
  const compact = useIsCompact()
  const selectable = enableRowSelection || Boolean(bulkActions?.length)

  const [internalSorting, setInternalSorting] = React.useState<SortingState>([])
  const sorting = controlledSorting ?? internalSorting
  const [selection, setSelection] = React.useState({
    key: selectionKey,
    rows: EMPTY_SELECTION,
  })
  if (selection.key !== selectionKey)
    setSelection({ key: selectionKey, rows: EMPTY_SELECTION })
  const rowSelection =
    controlledSelection ??
    (selection.key === selectionKey ? selection.rows : EMPTY_SELECTION)

  const { rows: tableData, groupOf } = React.useMemo(() => {
    const groupOf = new Map<TData, string>()
    if (!groups) return { rows: data, groupOf }
    for (const group of groups)
      for (const row of group.rows) groupOf.set(row, group.key)
    return { rows: [...groupOf.keys()], groupOf }
  }, [data, groups])

  const allColumns = React.useMemo(() => {
    const order = columnControls ? displayOrder(columnControls) : []
    const placed = order.flatMap(
      (id) => columns.find((column) => column.id === id) ?? []
    )
    return [
      ...(selectable ? [selectionColumn<TData>()] : []),
      ...(numberedRows ? [rowNumberColumn<TData>()] : []),
      ...placed,
      // Columns the view does not know, such as a row menu, come last.
      ...columns.filter((column) => !placed.includes(column)),
    ]
  }, [selectable, numberedRows, columns, columnControls])

  const table = useLegacyTable<TData>({
    data: tableData,
    columns: allColumns,
    state: { sorting, rowSelection, columnVisibility: columnVisibility ?? {} },
    getRowId: (row, index) => getRowId(row as TData, index),
    enableRowSelection: selectable,
    manualSorting: sortingMode === 'server',
    onSortingChange: (updater) => {
      const next = typeof updater === 'function' ? updater(sorting) : updater
      if (onSortingChange) onSortingChange(next)
      else setInternalSorting(next)
    },
    onRowSelectionChange: (updater) => {
      const next =
        typeof updater === 'function' ? updater(rowSelection) : updater
      if (onRowSelectionStateChange) onRowSelectionStateChange(next)
      else setSelection({ key: selectionKey, rows: next })
    },
    getCoreRowModel: getCoreRowModel(),
    ...(sortingMode === 'server'
      ? {}
      : { getSortedRowModel: getSortedRowModel() }),
  })

  const rows = table.getRowModel().rows
  type TableRowModel = (typeof rows)[number]
  const sections = groups?.map((group) => ({
    group,
    collapsed: collapsedGroups?.includes(group.key) ?? false,
    rows: rows.filter(
      (row) => groupOf.get(row.original as TData) === group.key
    ),
  }))
  // Numbers run on across sections, in the order the rows show.
  const rowNumbers = new Map(
    (sections ? sections.flatMap((section) => section.rows) : rows).map(
      (row, index) => [row.id, index + 1]
    )
  )
  const isEmpty = rows.length === 0 && Boolean(emptyState)

  const widths = useColumnWidths(
    table
      .getVisibleLeafColumns()
      .filter((column) => !EDGE_COLUMNS.has(column.id))
      .map((column) => ({ id: column.id, size: column.columnDef.size })),
    columnControls,
    { selectable, settings: Boolean(tableSettings) }
  )
  // An empty table has no columns to line up: it keeps to the card's width.
  const sized = isEmpty ? null : widths
  // A resized table keeps its widths; an empty last cell takes the rest.
  const filler = Boolean(sized && !sized.shared)
  const columnCount =
    Math.max(1, table.getVisibleLeafColumns().length) +
    (filler ? 1 : 0) +
    (tableSettings ? 1 : 0)
  const [dragged, setDragged] = React.useState<string | null>(null)

  /** Width and pin of a cell, and whether it is pinned. */
  function placement(column: { id: string; columnDef: { size?: number } }): {
    pinned: boolean
    style: React.CSSProperties
  } {
    const { size } = column.columnDef
    if (!sized || EDGE_COLUMNS.has(column.id)) {
      const pinned = Boolean(sized && columnControls?.pinned.length)
      return {
        pinned,
        style: {
          ...(size === undefined ? {} : { width: size }),
          ...(pinned ? { left: 0 } : {}),
        },
      }
    }
    const left = sized.offset(column.id)
    return {
      pinned: left !== undefined,
      style: {
        ...sized.style(column.id),
        ...(left === undefined ? {} : { left }),
      },
    }
  }

  function renderCells(row: TableRowModel) {
    return row.getVisibleCells().map((cell) => {
      const meta = metaOf(cell.column)
      const { pinned, style } = placement(cell.column)
      return (
        <TableCell
          key={cell.id}
          data-pinned={pinned || undefined}
          className={cn(
            isGrid && GRID.cell,
            sized && !wrapText && 'overflow-hidden text-ellipsis',
            wrapText && 'py-2 break-words whitespace-normal',
            meta?.align === 'right' && 'text-right tabular-nums',
            meta?.cellClassName
          )}
          style={style}
        >
          {cell.column.id === 'rowNumber' ? (
            <span className="text-caption text-fg-faint font-mono tabular-nums">
              {rowNumbers.get(row.id)}
            </span>
          ) : (
            flexRender(cell.column.columnDef.cell, cell.getContext())
          )}
        </TableCell>
      )
    })
  }

  function renderRow(row: TableRowModel) {
    const original = row.original as TData
    const href = getRowHref?.(original)
    const { className: extraClass, ...rowProps } = getRowProps?.(original) ?? {}
    const open = href || !onRowClick ? undefined : onRowClick
    const shared = {
      className: cn(
        'group/row',
        isGrid && GRID.row,
        open && 'cursor-pointer',
        typeof rowClassName === 'function'
          ? rowClassName(original)
          : rowClassName,
        extraClass
      ),
      onContextMenu: onRowContextMenu
        ? (event: React.MouseEvent<HTMLTableRowElement>) =>
            onRowContextMenu(original, event)
        : undefined,
      onFocus: onRowFocus ? () => onRowFocus(original) : undefined,
      ...rowProps,
    }
    const content = (
      <>
        {renderCells(row)}
        {filler ? <TableCell aria-hidden="true" className="p-0" /> : null}
        {tableSettings ? (
          <TableCell aria-hidden="true" className="p-0" />
        ) : null}
      </>
    )
    if (!href && !open && !selectable)
      return (
        <TableRow
          key={row.id}
          data-state={row.getIsSelected() ? 'selected' : undefined}
          {...shared}
        >
          {content}
        </TableRow>
      )
    return (
      <RecordTableRow
        key={row.id}
        href={href}
        selected={row.getIsSelected() || undefined}
        onClick={
          open
            ? (event) => {
                const target = event.target
                if (!(target instanceof Element)) return
                const control = target.closest(INTERACTIVE)
                if (!control || !event.currentTarget.contains(control))
                  open(original)
              }
            : undefined
        }
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return
          if (event.key === 'Enter' && open) {
            event.preventDefault()
            open(original)
          } else if (event.key === ' ' && row.getCanSelect()) {
            event.preventDefault()
            row.toggleSelected()
          }
        }}
        {...shared}
      >
        {content}
      </RecordTableRow>
    )
  }

  function renderHead() {
    return table.getHeaderGroups().map((headerGroup) => (
      <TableRow key={headerGroup.id} className="group/table-header">
        {headerGroup.headers.map((header) => {
          const { column } = header
          const meta = metaOf(column)
          const canSort = column.getCanSort()
          const sorted = column.getIsSorted()
          // A column under a view sorts by its label; its menu does the rest.
          const pressable = canSort && !columnControls
          const { pinned, style } = placement(column)
          const movable =
            !compact && columnControls?.order.includes(column.id)
              ? columnControls
              : null
          const label =
            meta?.label ??
            (typeof column.columnDef.header === 'string'
              ? column.columnDef.header
              : column.id)
          return (
            <TableHead
              key={header.id}
              data-pinned={pinned || undefined}
              aria-sort={
                sorted
                  ? sorted === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : undefined
              }
              className={cn(
                'group/table-column',
                pressable && 'cursor-pointer select-none',
                movable && 'relative',
                isGrid && GRID.head,
                meta?.align === 'right' && 'text-right',
                meta?.headerClassName
              )}
              style={style}
              onClick={pressable ? column.getToggleSortingHandler() : undefined}
              draggable={movable ? true : undefined}
              onDragStart={(event) => {
                if (!movable) return
                setDragged(column.id)
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', column.id)
              }}
              onDragEnd={() => setDragged(null)}
              onDragOver={(event) => {
                if (movable && reorderColumns(movable, dragged, column.id))
                  event.preventDefault()
              }}
              onDrop={(event) => {
                if (!movable) return
                event.preventDefault()
                const order = reorderColumns(movable, dragged, column.id)
                setDragged(null)
                if (order) movable.onOrderChange(order)
              }}
            >
              {header.isPlaceholder
                ? null
                : flexRender(column.columnDef.header, header.getContext())}
              {movable && sized ? (
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={`Resize ${label} column`}
                  aria-valuenow={sized.widthOf(column.id)}
                  tabIndex={0}
                  draggable
                  className="after:bg-line-strong absolute inset-y-0 right-0 w-2 cursor-col-resize touch-none outline-none after:absolute after:inset-y-2 after:right-0 after:w-0.5 after:rounded-full after:opacity-0 after:transition-opacity hover:after:opacity-100 focus-visible:after:opacity-100 active:after:opacity-100"
                  // The header around it drags to move the column.
                  onDragStart={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                  }}
                  onPointerDown={(event) => sized.startResize(event, column.id)}
                  onDoubleClick={() => sized.reset(column.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Home') sized.reset(column.id)
                    else if (event.key === 'ArrowLeft')
                      sized.nudge(column.id, -RESIZE_STEP)
                    else if (event.key === 'ArrowRight')
                      sized.nudge(column.id, RESIZE_STEP)
                    else return
                    event.preventDefault()
                  }}
                />
              ) : null}
            </TableHead>
          )
        })}
        {filler ? <TableHead aria-hidden="true" className="p-0" /> : null}
        {tableSettings ? (
          <TableHead
            data-pinned="end"
            className="px-0.5"
            style={{ width: SETTINGS_COLUMN_WIDTH, right: 0 }}
          >
            {tableSettings}
          </TableHead>
        ) : null}
      </TableRow>
    ))
  }

  function renderFooter() {
    const headers = table.getFooterGroups()[0]?.headers
    if (!showFooter || !headers) return null
    // The summary covers the leading columns that have no total of their own,
    // up to the first data column.
    let span = 0
    if (footerSummary)
      for (const { column } of headers) {
        if (column.columnDef.footer) break
        span += 1
        if (!EDGE_COLUMNS.has(column.id)) break
      }
    const cellClass = cn(
      'text-caption text-fg-muted h-9 px-2.5 font-medium whitespace-nowrap tabular-nums',
      isGrid && 'border-line bg-panel border-t border-r last:border-r-0'
    )
    return (
      <TableFooter
        data-slot="data-table-footer"
        className={cn(isGrid && GRID.footer)}
      >
        <TableRow>
          {span > 0 ? (
            <TableCell
              colSpan={span}
              data-slot="data-table-footer-summary"
              className={cellClass}
            >
              {footerSummary}
            </TableCell>
          ) : null}
          {headers.slice(span).map((header) => {
            const meta = metaOf(header.column)
            return (
              <TableCell
                key={header.id}
                className={cn(
                  cellClass,
                  meta?.align === 'right' && 'text-right',
                  meta?.footerClassName
                )}
              >
                {header.column.columnDef.footer
                  ? flexRender(
                      header.column.columnDef.footer,
                      header.getContext()
                    )
                  : null}
              </TableCell>
            )
          })}
          {filler ? <TableCell aria-hidden="true" /> : null}
          {tableSettings ? <TableCell aria-hidden="true" /> : null}
        </TableRow>
      </TableFooter>
    )
  }

  const tableContent = (
    <>
      {caption ? (
        <TableCaption className="sr-only">{caption}</TableCaption>
      ) : null}
      <TableHeader className={cn(isGrid && GRID.header)}>
        {renderHead()}
      </TableHeader>
      <TableBody>
        {isEmpty ? (
          <TableRow>
            <TableCell colSpan={columnCount} className="py-8 whitespace-normal">
              {emptyState}
            </TableCell>
          </TableRow>
        ) : sections ? (
          sections.map(({ group, collapsed, rows }) => (
            <React.Fragment key={group.key}>
              <GroupRow
                group={group}
                count={group.count ?? rows.length}
                collapsed={collapsed}
                columnCount={columnCount}
                onToggle={onToggleGroupCollapse}
              />
              {collapsed ? null : rows.map(renderRow)}
            </React.Fragment>
          ))
        ) : (
          rows.map(renderRow)
        )}
      </TableBody>
      {renderFooter()}
    </>
  )

  function renderInferredPhoneRow(row: TableRowModel) {
    const original = row.original as TData
    return (
      <InferredPhoneRow
        key={row.id}
        cells={row.getVisibleCells().map((cell) => ({
          id: cell.column.id,
          role: metaOf(cell.column)?.mobile,
          empty: isEmptyValue(cell),
          content: flexRender(cell.column.columnDef.cell, cell.getContext()),
        }))}
        clickable={Boolean(onRowClick)}
        className={cn(
          onRowClick && 'cursor-pointer',
          typeof rowClassName === 'function'
            ? rowClassName(original)
            : rowClassName
        )}
        data-state={row.getIsSelected() ? 'selected' : undefined}
        onClick={onRowClick ? () => onRowClick(original) : undefined}
        onContextMenu={
          onRowContextMenu
            ? (event) => onRowContextMenu(original, event)
            : undefined
        }
      />
    )
  }

  const inferredPhoneList = (
    <div data-slot="data-table-rows" className="md:hidden">
      {isEmpty ? (
        <div className="px-3.5 py-8">{emptyState}</div>
      ) : sections ? (
        <div className="divide-divider divide-y">
          {sections.map(({ group, rows }) => (
            <section key={group.key} aria-label={group.label}>
              <div className="bg-filled/70 text-caption text-fg-muted flex items-center justify-between px-3.5 py-1.5 font-medium">
                <span>{group.label}</span>
                <span className="tabular-nums">
                  {group.count ?? rows.length}
                </span>
              </div>
              <ul className="m-0 list-none p-0">
                {rows.map(renderInferredPhoneRow)}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <ul className="m-0 list-none p-0">
          {rows.map(renderInferredPhoneRow)}
        </ul>
      )}
      {showFooter && (footerSummary || phoneFooterMetrics) ? (
        <div
          data-slot="data-table-phone-footer"
          className="border-divider text-caption text-fg-muted flex flex-wrap items-center justify-between gap-2 border-t px-3.5 py-2 tabular-nums"
        >
          {footerSummary ? <span>{footerSummary}</span> : null}
          {phoneFooterMetrics ? (
            <div className="flex flex-wrap items-center gap-3">
              {phoneFooterMetrics}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )

  const body =
    phoneRow && compact ? (
      <PhoneRecordList
        rows={rows.map((row) => row.original as TData)}
        definition={phoneRow}
        emptyState={emptyState}
        swipe={Boolean(phoneRow.actions)}
      />
    ) : (
      <>
        <div
          data-phone-layout={phoneLayout}
          className={
            phoneLayout === 'scroll'
              ? 'max-md:[&_td:first-child]:bg-panel max-md:[&_th:first-child]:bg-panel max-md:overflow-x-auto max-md:[&_td:first-child]:sticky max-md:[&_td:first-child]:left-0 max-md:[&_th:first-child]:sticky max-md:[&_th:first-child]:left-0 max-md:[&_th:first-child]:z-[1]'
              : 'max-md:hidden'
          }
        >
          {isGrid ? (
            <div
              data-console-ds
              data-slot="data-grid-container"
              className="relative max-h-[min(72vh,48rem)] overflow-auto"
            >
              <table
                data-slot="data-grid-table"
                data-density={density}
                className={cn(
                  'w-full caption-bottom border-separate border-spacing-0 tabular-nums',
                  className
                )}
              >
                {tableContent}
              </table>
            </div>
          ) : (
            <Table
              className={cn(sized && 'table-fixed', className)}
              // Column widths are shares of the card, not of the window.
              containerClassName={cn(widths && '@container')}
              density={density}
              style={sized ? { minWidth: sized.tableWidth } : undefined}
            >
              {tableContent}
            </Table>
          )}
        </div>
        {phoneRow || phoneLayout === 'scroll' ? null : inferredPhoneList}
      </>
    )

  const actionBar = bulkActions?.length ? (
    <DataTableActionBar
      rows={table
        .getSelectedRowModel()
        .rows.map((row) => row.original as TData)}
      actions={bulkActions}
      onClear={() => table.setRowSelection({})}
    />
  ) : null

  if (!card)
    return (
      <>
        {toolbar}
        {body}
        {actionBar}
        {pagination}
      </>
    )

  return (
    <>
      <section
        data-console-ds
        data-slot="data-table-card"
        className="bg-panel border-line rounded-card py-card flex flex-col gap-4 border"
      >
        {title || toolbar ? (
          <div className="px-card flex flex-wrap items-center justify-between gap-3">
            {title ? (
              <h2 className="text-heading text-fg min-w-0">{title}</h2>
            ) : (
              <span />
            )}
            {toolbar ? (
              <div className="flex items-center gap-2">{toolbar}</div>
            ) : null}
          </div>
        ) : null}
        <div className="px-card max-md:px-0">{body}</div>
      </section>
      {actionBar}
      {pagination}
    </>
  )
}

/** A section's header: its value and the number of records in it. */
function GroupRow<TData>({
  group,
  count,
  collapsed,
  columnCount,
  onToggle,
}: {
  group: DataTableGroup<TData>
  count: number
  collapsed: boolean
  columnCount: number
  onToggle?: (groupKey: string) => void
}) {
  const Chevron = collapsed ? ChevronRight : ChevronDown
  const content = (
    <>
      {onToggle ? (
        <Chevron aria-hidden="true" className="text-fg-muted size-4 shrink-0" />
      ) : null}
      {group.badge}
      <span>{group.label}</span>
      <span className="text-fg-muted font-normal tabular-nums">{count}</span>
    </>
  )
  const layout = 'sticky left-3 inline-flex items-center gap-2'
  return (
    <TableRow data-slot="data-table-group">
      <TableCell
        colSpan={columnCount}
        className="border-line text-caption text-fg h-8 border-b px-3 font-medium"
      >
        {onToggle ? (
          <button
            type="button"
            aria-expanded={!collapsed}
            aria-label={[group.fieldLabel, group.label, String(count)]
              .filter(Boolean)
              .join(', ')}
            className={cn(
              layout,
              'rounded-control min-h-8 outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)'
            )}
            onClick={() => onToggle(group.key)}
          >
            {content}
          </button>
        ) : (
          <div className={layout}>{content}</div>
        )}
      </TableCell>
    </TableRow>
  )
}

export { DataTable, type DataTableProps }

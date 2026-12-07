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

import type { ViewPreference } from '@/lib/personalization/views'
import { cn } from '@/lib/utils'
import { ChevronRight } from '@/components/ui/icons'
import { RecordTableRow } from '@/components/patterns/record-table-row'
import { Checkbox } from '@/design-system/forms/checkbox'
import {
  COMPACT_VIEW_REF,
  densityFromPreference,
  densityResource,
  type DensityList,
  type TableDensity,
} from './table-density'
import { useViewPreference } from './use-view-preference'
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
  mobile?: DataTableMobileRole
  align?: 'left' | 'right'
  headerClassName?: string
  cellClassName?: string
  footerClassName?: string
}

export type DataTableGroup<TData> = {
  key: string
  label: string
  count?: number
  badge?: React.ReactNode
  rows: readonly TData[]
}

interface DataTableProps<TData extends RowData> {
  columns: LegacyColumnDef<TData, unknown>[]
  data: TData[]
  onRowClick?: (row: TData) => void
  /** When this returns a URL, the desktop row renders as `<RecordTableRow>` without `onRowClick`. */
  getRowHref?: (row: TData) => string | undefined
  emptyState?: React.ReactNode
  className?: string
  rowClassName?: string | ((row: TData) => string)
  layout?: 'table' | 'grid'
  /**
   * `'default'` is Console's hairline table with lifted hover tiles.
   * `'grid'` is the dense spreadsheet grid (f05.png): sticky header, cell
   * grid hairlines, numbered rows, inline group headers, and summary footer,
   * falling back to Console's phone list below `md`.
   */
  variant?: 'default' | 'grid'
  /**
   * `'rows'` replaces the table with one compact row per record below `md`.
   * `'scroll'` keeps the table, scrolling sideways with its first column fixed.
   */
  phoneLayout?: 'rows' | 'scroll'
  /** Prepend a 1-based row number gutter (`#`) on desktop. */
  numberedRows?: boolean
  /** Starting 1-based offset for row numbers (defaults to 0, first row = 1). */
  rowNumberOffset?: number
  /** Pin the table header while scrolling inside the container. */
  stickyHeader?: boolean
  /** Render the column summary footer row (`<tfoot>`). */
  showFooter?: boolean
  /** Leading summary text in the footer (e.g. "21 runs (loaded page)"). */
  footerSummary?: React.ReactNode
  /** Optional summary metrics shown under Console's phone list when `showFooter` is set. */
  phoneFooterMetrics?: React.ReactNode
  /** Optional grouped sections rendered inline within one desktop grid table and phone list. */
  groups?: readonly DataTableGroup<TData>[]
  /** Controlled column visibility state. */
  columnVisibility?: ColumnVisibilityState
  onColumnVisibilityChange?: OnChangeFn<ColumnVisibilityState>
  /** Controlled sorting state. */
  sorting?: SortingState
  onSortingChange?: OnChangeFn<SortingState>
  manualSorting?: boolean
  /** Controlled row selection state and stable row ID accessor. */
  rowSelection?: RowSelectionState
  onRowSelectionStateChange?: OnChangeFn<RowSelectionState>
  getRowId?: (originalRow: TData, index: number) => string
  /** Optional screen-reader caption for the table. */
  caption?: string
  /** Scroll wrapper class override for `variant="grid"`. */
  scrollContainerClassName?: string
  /** Optional per-row context menu, focus, and extra attributes. */
  onRowContextMenu?: (row: TData, event: React.MouseEvent<HTMLElement>) => void
  onRowFocus?: (row: TData) => void
  getRowProps?: (
    row: TData
  ) => React.HTMLAttributes<HTMLTableRowElement> &
    Record<`data-${string}`, string | undefined>
  /**
   * Toolbar content. Inside a `card` it sits on the title row, to the right of
   * `title`; without one it renders above the table, as before.
   */
  toolbar?: React.ReactNode
  /**
   * Prepend a checkbox column and enable row multi-selection.
   * Selected rows are reported via `onRowSelectionChange`.
   */
  enableRowSelection?: boolean
  /** Called whenever the row selection changes. */
  onRowSelectionChange?: (rows: TData[]) => void
  /** Card heading, on the left of the title row. Used with `card`. */
  title?: React.ReactNode
  /** Pagination rendered below the surface, such as `DataTablePagination`. */
  pagination?: React.ReactNode
  /**
   * Hold the title row, toolbar and table in one card, as in the
   * reference. Leave it off when the caller already supplies the card.
   */
  card?: boolean
  /** Row height: comfortable (56px) by default, compact (42px) as an option. */
  density?: TableDensity
  /**
   * Show a Comfortable / Compact switch in the toolbar and store the choice
   * for this list with the view preferences. `initial` is the list's stored
   * `<list>.density` preference, when the page loaded it.
   */
  densityPreference?: { list: DensityList; initial?: ViewPreference }
}

/**
 * How a column shows in the phone row: `primary` is the leading content,
 * `meta` joins the muted line under it, `trailing` sits on the right, and
 * `hidden` is left out. Set it on a column as `meta: { mobile: 'hidden' }`;
 * without it the first column is primary, `status` and `actions` are trailing,
 * `select` is hidden and everything else is meta.
 */
type DataTableMobileRole = 'primary' | 'meta' | 'trailing' | 'hidden'

/** Side padding of a phone row, in px. Matches `.ds-mrow` in components.css. */
const ROW_PAD = 14

/** The phone row shows at most this many meta values. */
const MAX_META_VALUES = 2

/** How many meta cells are rendered, so empty ones can drop out and others fill in. */
const MAX_META_CANDIDATES = 6

function mobileRoleOf(
  column: { id: string; columnDef: { meta?: unknown } },
  isFirst: boolean
): DataTableMobileRole {
  const declared = (column.columnDef.meta as DataTableColumnMeta | undefined)
    ?.mobile
  if (declared) return declared
  if (column.id === 'select' || column.id === 'rowNumber') return 'hidden'
  if (column.id === 'status' || column.id === 'actions') return 'trailing'
  return isFirst ? 'primary' : 'meta'
}

function columnMetaOf(column: {
  columnDef: { meta?: unknown }
}): DataTableColumnMeta | undefined {
  return column.columnDef.meta as DataTableColumnMeta | undefined
}

/** A meta cell with nothing to say: an empty accessor value or a dash. */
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

/**
 * One phone row. After layout it settles two things the markup cannot know:
 * the meta line shows the first two cells that have something to say (a cell
 * whose content is empty, a dash, or only a logo drops out), and the meta line
 * and hairline start under the title text, not under the avatar, which it finds
 * by measuring where the lead's link begins. It runs again when the row is
 * shown, since the phone list has no size on desktop.
 */
function PhoneRow({ className, ...props }: React.ComponentProps<'li'>) {
  const ref = React.useRef<HTMLLIElement>(null)

  React.useLayoutEffect(() => {
    const row = ref.current
    if (!row) return
    const rowElement: HTMLLIElement = row

    function measure() {
      let shown = 0
      rowElement
        .querySelectorAll<HTMLElement>('.ds-mrow-meta > span')
        .forEach((span) => {
          const text = (span.innerText ?? span.textContent ?? '').trim()
          // A bare dash or a "+4" overflow count says nothing on its own.
          const isEmpty = text === '' || text === '—' || /^\+\d+$/.test(text)
          const hide = isEmpty || shown >= MAX_META_VALUES
          span.hidden = hide
          if (!hide) shown += 1
        })
      rowElement.dataset.metaReady = 'true'

      const link = rowElement.querySelector<HTMLElement>('.ds-mrow-lead a')
      if (!link) return
      const indent = `${Math.max(
        0,
        Math.round(
          link.getBoundingClientRect().left -
            rowElement.getBoundingClientRect().left
        ) - ROW_PAD
      )}px`
      if (rowElement.style.getPropertyValue('--mrow-indent') !== indent) {
        rowElement.style.setProperty('--mrow-indent', indent)
      }
    }

    measure()
    // Once more after the first paint, when styles and cell effects settled.
    const frame = requestAnimationFrame(measure)
    if (typeof ResizeObserver === 'undefined') {
      return () => cancelAnimationFrame(frame)
    }
    const resize = new ResizeObserver(measure)
    resize.observe(rowElement)
    // Cells that settle after mount (an avatar swapping to its fallback)
    // change what the meta line has to say.
    const mutation = new MutationObserver(measure)
    mutation.observe(rowElement, {
      childList: true,
      subtree: true,
      characterData: true,
    })
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      mutation.disconnect()
    }
  }, [])

  return <li ref={ref} className={cn('ds-mrow', className)} {...props} />
}

function DataTable<TData extends RowData>({
  columns,
  data,
  onRowClick,
  getRowHref,
  emptyState,
  className,
  rowClassName,
  layout = 'table',
  variant = 'default',
  phoneLayout = 'rows',
  numberedRows = false,
  rowNumberOffset = 0,
  stickyHeader,
  showFooter = false,
  footerSummary,
  phoneFooterMetrics,
  groups,
  columnVisibility: controlledColumnVisibility,
  onColumnVisibilityChange,
  sorting: controlledSorting,
  onSortingChange,
  manualSorting = false,
  rowSelection: controlledRowSelection,
  onRowSelectionStateChange,
  getRowId,
  caption,
  scrollContainerClassName,
  onRowContextMenu,
  onRowFocus,
  getRowProps,
  toolbar,
  enableRowSelection = false,
  onRowSelectionChange,
  title,
  pagination,
  card = false,
  density: densityProp = 'comfortable',
  densityPreference,
}: DataTableProps<TData>) {
  const isGridVariant = variant === 'grid'
  const isStickyHeader = stickyHeader ?? isGridVariant
  const [storedDensity, setStoredDensity] = React.useState(() =>
    densityFromPreference(densityPreference?.initial)
  )
  const density = densityPreference
    ? storedDensity
    : isGridVariant
      ? 'compact'
      : densityProp
  const densitySwitch = densityPreference ? (
    <StoredDensitySwitch
      list={densityPreference.list}
      initial={densityPreference.initial}
      onDensity={setStoredDensity}
    />
  ) : null
  const tools =
    toolbar || densitySwitch ? (
      <>
        {toolbar}
        {densitySwitch}
      </>
    ) : null

  const [internalSorting, setInternalSorting] = React.useState<SortingState>([])
  const [internalRowSelection, setInternalRowSelection] =
    React.useState<RowSelectionState>({})
  const [internalColumnVisibility, setInternalColumnVisibility] =
    React.useState<ColumnVisibilityState>({})

  const sorting = controlledSorting ?? internalSorting
  const rowSelection = controlledRowSelection ?? internalRowSelection
  const columnVisibility =
    controlledColumnVisibility ?? internalColumnVisibility

  const { effectiveData, groupKeyByRow } = React.useMemo(() => {
    if (!groups) {
      return { effectiveData: data, groupKeyByRow: null }
    }
    const flat: TData[] = []
    const byRow = new Map<TData, string>()
    for (const group of groups) {
      for (const row of group.rows) {
        flat.push(row)
        byRow.set(row, group.key)
      }
    }
    return { effectiveData: flat, groupKeyByRow: byRow }
  }, [data, groups])

  const selectionColumn: LegacyColumnDef<TData, unknown> = React.useMemo(
    () =>
      ({
        id: 'select',
        enableSorting: false,
        enableHiding: false,
        size: 36,
        meta: {
          mobile: 'hidden',
          headerClassName: 'w-9 px-2 text-center',
          cellClassName: 'w-9 px-2 text-center',
        } satisfies DataTableColumnMeta,
        header: ({ table }: { table: LegacyReactTable<TData> }) => {
          const allSelected = table.getIsAllPageRowsSelected()
          const someSelected = table.getIsSomePageRowsSelected()

          return (
            <Checkbox
              checked={allSelected}
              indeterminate={!allSelected && someSelected}
              onCheckedChange={(checked) =>
                table.toggleAllPageRowsSelected(!!checked)
              }
              aria-label="Select all"
            />
          )
        },
        cell: ({
          row,
        }: {
          row: {
            getIsSelected: () => boolean
            getCanSelect: () => boolean
            toggleSelected: (value?: boolean) => void
          }
        }) => (
          <Checkbox
            checked={row.getIsSelected()}
            disabled={!row.getCanSelect()}
            onClick={(event) => event.stopPropagation()}
            onCheckedChange={(checked) => row.toggleSelected(!!checked)}
            aria-label="Select row"
          />
        ),
      }) as unknown as LegacyColumnDef<TData, unknown>,
    []
  )

  const rowNumberColumn: LegacyColumnDef<TData, unknown> = React.useMemo(
    () =>
      ({
        id: 'rowNumber',
        enableSorting: false,
        enableHiding: false,
        size: 42,
        meta: {
          mobile: 'hidden',
          align: 'right',
          headerClassName: 'w-10 px-2 text-right',
          cellClassName: 'w-10 px-2 text-right text-caption text-fg-faint',
        } satisfies DataTableColumnMeta,
        header: () => (
          <span aria-label="Row number" className="text-fg-faint font-mono">
            #
          </span>
        ),
        cell: ({ row }: { row: { id: string; index: number } }) => (
          <span className="text-caption text-fg-faint font-mono tabular-nums">
            {rowNumberOffset + row.index + 1}
          </span>
        ),
      }) as unknown as LegacyColumnDef<TData, unknown>,
    [rowNumberOffset]
  )

  const resolvedColumns = React.useMemo(() => {
    const leading: LegacyColumnDef<TData, unknown>[] = []
    if (enableRowSelection) leading.push(selectionColumn)
    if (numberedRows) leading.push(rowNumberColumn)
    return leading.length > 0 ? [...leading, ...columns] : columns
  }, [
    enableRowSelection,
    numberedRows,
    selectionColumn,
    rowNumberColumn,
    columns,
  ])

  const handleSortingChange: OnChangeFn<SortingState> = (updater) => {
    if (onSortingChange) {
      onSortingChange(updater)
      return
    }
    setInternalSorting(updater)
  }

  const handleColumnVisibilityChange: OnChangeFn<ColumnVisibilityState> = (
    updater
  ) => {
    if (onColumnVisibilityChange) {
      onColumnVisibilityChange(updater)
      return
    }
    setInternalColumnVisibility(updater)
  }

  const table = useLegacyTable<TData>({
    data: effectiveData,
    columns: resolvedColumns,
    state: {
      sorting,
      rowSelection,
      columnVisibility,
    },
    getRowId: getRowId
      ? (row, index) => getRowId(row as TData, index)
      : undefined,
    enableRowSelection,
    manualSorting,
    onSortingChange: handleSortingChange,
    onColumnVisibilityChange: handleColumnVisibilityChange,
    onRowSelectionChange: (
      updater:
        RowSelectionState | ((old: RowSelectionState) => RowSelectionState)
    ) => {
      const next =
        typeof updater === 'function' ? updater(rowSelection) : updater
      if (onRowSelectionStateChange) {
        onRowSelectionStateChange(next)
      } else {
        setInternalRowSelection(next)
      }
      if (onRowSelectionChange) {
        const selectedRows = effectiveData.filter((row, idx) => {
          const id = getRowId ? getRowId(row, idx) : String(idx)
          return Boolean(next[id])
        })
        onRowSelectionChange(selectedRows)
      }
    },
    getCoreRowModel: getCoreRowModel(),
    ...(manualSorting ? {} : { getSortedRowModel: getSortedRowModel() }),
  })

  const sortedRows = table.getRowModel().rows
  const renderedSections = React.useMemo(() => {
    if (!groups || !groupKeyByRow) return null
    const bucketed = new Map<string, typeof sortedRows>()
    for (const group of groups) bucketed.set(group.key, [])
    for (const row of sortedRows) {
      const key = groupKeyByRow.get(row.original as TData)
      if (key !== undefined) bucketed.get(key)?.push(row)
    }
    return groups.map((group) => ({
      ...group,
      tableRows: bucketed.get(group.key) ?? [],
    }))
  }, [groups, groupKeyByRow, sortedRows])

  // Keep continuous 1-based visual row numbers across flat and grouped views.
  const visualRowNumbers = new Map<string, number>()
  if (renderedSections) {
    let cursor = rowNumberOffset
    for (const section of renderedSections) {
      for (const row of section.tableRows) {
        cursor += 1
        visualRowNumbers.set(row.id, cursor)
      }
    }
  } else {
    sortedRows.forEach((row, index) => {
      visualRowNumbers.set(row.id, rowNumberOffset + index + 1)
    })
  }

  const visibleLeafColCount = Math.max(1, table.getVisibleLeafColumns().length)
  const hasVisibleRows = renderedSections
    ? renderedSections.length > 0 &&
      (renderedSections.some((section) => section.tableRows.length > 0) ||
        !emptyState)
    : sortedRows.length > 0

  function renderDesktopRow(row: (typeof sortedRows)[number]) {
    const original = row.original as TData
    const rowHref = getRowHref ? getRowHref(original) : undefined
    const extraProps = getRowProps ? getRowProps(original) : undefined
    const { className: extraRowClass, ...restRowProps } = extraProps ?? {}
    const resolvedClassName = cn(
      isGridVariant &&
        'bg-panel hover:bg-hover data-[state=selected]:bg-accent-soft transition-colors',
      !rowHref && onRowClick && 'cursor-pointer',
      typeof rowClassName === 'function'
        ? rowClassName(original)
        : rowClassName,
      extraRowClass
    )
    const cells = row.getVisibleCells().map((cell) => {
      const meta = columnMetaOf(cell.column)
      return (
        <TableCell
          key={cell.id}
          className={cn(
            isGridVariant &&
              'border-divider text-small text-fg h-10 border-r border-b px-2.5 align-middle whitespace-nowrap last:border-r-0',
            meta?.align === 'right' && 'text-right tabular-nums',
            meta?.cellClassName
          )}
          style={
            cell.column.columnDef.size !== undefined
              ? { width: cell.column.getSize() }
              : undefined
          }
        >
          {cell.column.id === 'rowNumber' ? (
            <span className="text-caption text-fg-faint font-mono tabular-nums">
              {visualRowNumbers.get(row.id) ?? rowNumberOffset + row.index + 1}
            </span>
          ) : (
            flexRender(cell.column.columnDef.cell, cell.getContext())
          )}
        </TableCell>
      )
    })

    if (rowHref) {
      return (
        <RecordTableRow
          key={row.id}
          href={rowHref}
          selected={row.getIsSelected() || undefined}
          className={resolvedClassName}
          onContextMenu={
            onRowContextMenu
              ? (event) => onRowContextMenu(original, event)
              : undefined
          }
          onFocus={onRowFocus ? () => onRowFocus(original) : undefined}
          {...restRowProps}
        >
          {cells}
        </RecordTableRow>
      )
    }

    return (
      <TableRow
        key={row.id}
        data-state={row.getIsSelected() ? 'selected' : undefined}
        className={resolvedClassName}
        onClick={onRowClick ? () => onRowClick(original) : undefined}
        onContextMenu={
          onRowContextMenu
            ? (event) => onRowContextMenu(original, event)
            : undefined
        }
        onFocus={onRowFocus ? () => onRowFocus(original) : undefined}
        {...restRowProps}
      >
        {cells}
      </TableRow>
    )
  }

  function renderPhoneRow(row: (typeof sortedRows)[number]) {
    const cells = row.getVisibleCells()
    const firstId = cells.find(
      (c) => c.column.id !== 'select' && c.column.id !== 'rowNumber'
    )?.column.id
    const roleOf = (cell: (typeof cells)[number]) =>
      mobileRoleOf(cell.column, cell.column.id === firstId)
    const lead = cells.filter((c) => roleOf(c) === 'primary')
    const meta = cells
      .filter((c) => roleOf(c) === 'meta' && !isEmptyValue(c))
      .slice(0, MAX_META_CANDIDATES)
    const trailing = cells.filter((c) => roleOf(c) === 'trailing')

    return (
      <PhoneRow
        key={row.id}
        className={cn(
          onRowClick && 'cursor-pointer',
          typeof rowClassName === 'function'
            ? rowClassName(row.original as TData)
            : rowClassName
        )}
        data-state={row.getIsSelected() ? 'selected' : undefined}
        data-clickable={onRowClick ? 'true' : undefined}
        onClick={
          onRowClick ? () => onRowClick(row.original as TData) : undefined
        }
        onContextMenu={
          onRowContextMenu
            ? (event) => onRowContextMenu(row.original as TData, event)
            : undefined
        }
      >
        <div className="ds-mrow-lead">
          {lead.map((cell) => (
            <React.Fragment key={cell.id}>
              {flexRender(cell.column.columnDef.cell, cell.getContext())}
            </React.Fragment>
          ))}
        </div>
        {meta.length > 0 ? (
          <div className="ds-mrow-meta">
            {meta.map((cell) => (
              <span key={cell.id}>
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </span>
            ))}
          </div>
        ) : null}
        {trailing.length > 0 ? (
          <div
            className="ds-mrow-trailing"
            onClick={(event) => event.stopPropagation()}
          >
            {trailing.map((cell) => (
              <React.Fragment key={cell.id}>
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </React.Fragment>
            ))}
          </div>
        ) : null}
        <ChevronRight aria-hidden="true" className="ds-mrow-chevron size-4" />
      </PhoneRow>
    )
  }

  function renderFooterRow() {
    if (!showFooter) return null
    const footerGroups = table.getFooterGroups()
    const footerGroup = footerGroups[0]
    if (!footerGroup) return null
    const headers = footerGroup.headers

    // Merge leading non-metric columns (`select`, `rowNumber`, and first data
    // column when it defines no custom footer) so `footerSummary` renders flush-left
    // without stretching narrow gutter columns (f05.png).
    let summarySpan = 0
    if (footerSummary) {
      for (const header of headers) {
        const hasCustomFooter =
          !header.isPlaceholder && Boolean(header.column.columnDef.footer)
        if (hasCustomFooter) break
        summarySpan += 1
        if (header.column.id !== 'select' && header.column.id !== 'rowNumber') {
          break
        }
      }
    }

    return (
      <TableFooter
        data-slot="data-table-footer"
        className={cn(
          isGridVariant &&
            'bg-panel sticky bottom-0 z-10 shadow-[0_-1px_0_0_var(--console-border)]'
        )}
      >
        <TableRow>
          {summarySpan > 0 ? (
            <TableCell
              colSpan={summarySpan}
              data-slot="data-table-footer-summary"
              className={cn(
                'text-caption text-fg-muted h-9 px-2.5 font-medium whitespace-nowrap tabular-nums',
                isGridVariant && 'border-line bg-panel border-t border-r'
              )}
            >
              {footerSummary}
            </TableCell>
          ) : null}
          {headers.slice(summarySpan).map((header) => {
            const meta = columnMetaOf(header.column)
            const content =
              header.isPlaceholder || !header.column.columnDef.footer
                ? null
                : flexRender(
                    header.column.columnDef.footer,
                    header.getContext()
                  )
            return (
              <TableCell
                key={header.id}
                className={cn(
                  'text-caption text-fg-muted h-9 px-2.5 font-medium whitespace-nowrap tabular-nums',
                  isGridVariant &&
                    'border-line bg-panel border-t border-r last:border-r-0',
                  meta?.align === 'right' && 'text-right',
                  meta?.footerClassName
                )}
              >
                {content}
              </TableCell>
            )
          })}
        </TableRow>
      </TableFooter>
    )
  }

  const desktopTableContent = (
    <>
      {caption ? (
        <TableCaption className="sr-only">{caption}</TableCaption>
      ) : null}
      <TableHeader
        className={cn(
          isStickyHeader &&
            'bg-panel sticky top-0 z-10 shadow-[0_1px_0_0_var(--console-border)]'
        )}
      >
        {table.getHeaderGroups().map((headerGroup) => (
          <TableRow key={headerGroup.id}>
            {headerGroup.headers.map((header) => {
              const canSort = header.column.getCanSort()
              const meta = columnMetaOf(header.column)
              return (
                <TableHead
                  key={header.id}
                  className={cn(
                    canSort && 'cursor-pointer select-none',
                    isGridVariant &&
                      'border-line bg-panel text-caption text-fg-muted h-9 border-r border-b px-2.5 font-medium whitespace-nowrap last:border-r-0',
                    meta?.align === 'right' && 'text-right',
                    meta?.headerClassName
                  )}
                  style={
                    header.column.columnDef.size !== undefined
                      ? { width: header.column.getSize() }
                      : undefined
                  }
                  onClick={
                    canSort
                      ? header.column.getToggleSortingHandler()
                      : undefined
                  }
                >
                  {header.isPlaceholder
                    ? null
                    : flexRender(
                        header.column.columnDef.header,
                        header.getContext()
                      )}
                </TableHead>
              )
            })}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {!hasVisibleRows && emptyState ? (
          <TableRow>
            <TableCell colSpan={visibleLeafColCount} className="py-8">
              {emptyState}
            </TableCell>
          </TableRow>
        ) : renderedSections ? (
          renderedSections.map((section) => (
            <React.Fragment key={section.key}>
              <TableRow
                data-slot="data-grid-group"
                className="bg-filled/70 hover:bg-filled/70"
              >
                <TableCell
                  colSpan={visibleLeafColCount}
                  className="border-line text-caption text-fg h-8 border-b px-3 font-medium"
                >
                  <div className="flex items-center gap-2">
                    <span>{section.label}</span>
                    {section.badge}
                    <span className="text-fg-muted font-normal tabular-nums">
                      {section.count ?? section.tableRows.length}
                    </span>
                  </div>
                </TableCell>
              </TableRow>
              {section.tableRows.map((row) => renderDesktopRow(row))}
            </React.Fragment>
          ))
        ) : (
          sortedRows.map((row) => renderDesktopRow(row))
        )}
      </TableBody>
      {renderFooterRow()}
    </>
  )

  const body =
    layout === 'grid' ? (
      effectiveData.length === 0 && emptyState ? (
        <>{emptyState}</>
      ) : (
        <div
          data-console-ds
          className={cn(
            'grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3',
            className
          )}
        >
          {sortedRows.map((row) => {
            const visibleCells = row
              .getVisibleCells()
              .filter(
                (cell) =>
                  cell.column.id !== 'select' && cell.column.id !== 'rowNumber'
              )
            const firstCell = visibleCells[0]
            const otherCells = visibleCells.slice(1)

            return (
              <div
                key={row.id}
                className={cn(
                  'bg-panel border-line rounded-card flex flex-col gap-4 border p-5 transition-colors',
                  onRowClick &&
                    'hover:bg-raised hover:shadow-raised cursor-pointer'
                )}
                onClick={
                  onRowClick
                    ? () => onRowClick(row.original as TData)
                    : undefined
                }
              >
                {firstCell && (
                  <div className="text-body text-fg truncate font-medium">
                    {flexRender(
                      firstCell.column.columnDef.cell,
                      firstCell.getContext()
                    )}
                  </div>
                )}
                {otherCells.length > 0 && (
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                    {otherCells.map((cell) => (
                      <div key={cell.id} className="flex flex-col gap-1">
                        <dt className="text-small text-fg-muted">
                          {(() => {
                            const header = table
                              .getFlatHeaders()
                              .find((h) => h.column.id === cell.column.id)
                            return header && !header.isPlaceholder
                              ? flexRender(
                                  header.column.columnDef.header,
                                  header.getContext()
                                )
                              : null
                          })()}
                        </dt>
                        <dd className="text-body text-fg">
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext()
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )
          })}
        </div>
      )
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
          {isGridVariant ? (
            <div
              data-console-ds
              data-slot="data-grid-container"
              className={cn(
                'relative max-h-[min(72vh,48rem)] overflow-auto',
                scrollContainerClassName
              )}
            >
              <table
                data-slot="data-grid-table"
                data-density={density}
                className={cn(
                  'w-full caption-bottom border-separate border-spacing-0 tabular-nums',
                  className
                )}
              >
                {desktopTableContent}
              </table>
            </div>
          ) : (
            <Table className={className} density={density}>
              {desktopTableContent}
            </Table>
          )}
        </div>

        {/* Phone: no headers, one compact row per record. */}
        {phoneLayout === 'scroll' ? null : (
          <div data-slot="data-table-rows" className="md:hidden">
            {!hasVisibleRows && emptyState ? (
              <div className="px-3.5 py-8">{emptyState}</div>
            ) : renderedSections ? (
              <div className="divide-divider divide-y">
                {renderedSections.map((section) => (
                  <section key={section.key} aria-label={section.label}>
                    <div className="bg-filled/70 text-caption text-fg-muted flex items-center justify-between px-3.5 py-1.5 font-medium">
                      <span>{section.label}</span>
                      <span className="tabular-nums">
                        {section.count ?? section.tableRows.length}
                      </span>
                    </div>
                    <ul className="m-0 list-none p-0">
                      {section.tableRows.map((row) => renderPhoneRow(row))}
                    </ul>
                  </section>
                ))}
              </div>
            ) : (
              <ul className="m-0 list-none p-0">
                {sortedRows.map((row) => renderPhoneRow(row))}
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
        )}
      </>
    )

  if (!card) {
    return (
      <>
        {toolbar}
        {densitySwitch ? (
          <div className="flex justify-end">{densitySwitch}</div>
        ) : null}
        {body}
        {pagination}
      </>
    )
  }

  return (
    <>
      <section
        data-console-ds
        data-slot="data-table-card"
        className="bg-panel border-line rounded-card py-card flex flex-col gap-4 border"
      >
        {title || tools ? (
          <div className="px-card flex flex-wrap items-center justify-between gap-3">
            {title ? (
              <h2 className="text-heading text-fg min-w-0">{title}</h2>
            ) : (
              <span />
            )}
            {tools ? (
              <div className="flex items-center gap-2">{tools}</div>
            ) : null}
          </div>
        ) : null}
        <div className="px-card max-md:px-0">{body}</div>
      </section>
      {pagination ? (
        <div data-slot="data-table-pagination" className="mt-[12px]">
          {pagination}
        </div>
      ) : null}
    </>
  )
}

const DENSITY_LABELS: Record<TableDensity, string> = {
  comfortable: 'Comfortable',
  compact: 'Compact',
}

/**
 * The density switch for a list whose choice is stored. The stored preference
 * is the truth: a failed save reverts it, and the table follows.
 */
function StoredDensitySwitch({
  list,
  initial,
  onDensity,
}: {
  list: DensityList
  initial?: ViewPreference
  onDensity: (density: TableDensity) => void
}) {
  const { preference, pending, update } = useViewPreference(
    densityResource(list),
    initial
  )
  const value = densityFromPreference(preference)
  React.useEffect(() => onDensity(value), [onDensity, value])
  return (
    <DensitySwitch
      value={value}
      disabled={pending}
      onChange={(next) =>
        void update(
          next === 'compact' ? 'set-default' : 'clear-default',
          next === 'compact' ? COMPACT_VIEW_REF : undefined
        )
      }
    />
  )
}

/** Comfortable / Compact, as a segmented control. Desktop only: phones show rows. */
function DensitySwitch({
  value,
  disabled,
  onChange,
}: {
  value: TableDensity
  disabled?: boolean
  onChange: (density: TableDensity) => void
}) {
  return (
    <div
      data-console-ds
      data-slot="data-table-density"
      role="group"
      aria-label="Row density"
      className="ds-segmented h-(--console-control-sm) shrink-0 max-md:hidden"
    >
      {(['comfortable', 'compact'] as const).map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          disabled={disabled}
          onClick={() => {
            if (option !== value) onChange(option)
          }}
          className="ds-segment text-small outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
        >
          {DENSITY_LABELS[option]}
        </button>
      ))}
    </div>
  )
}

export { DataTable, type DataTableProps, type DataTableMobileRole }

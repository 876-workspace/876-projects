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
  type RowSelectionState,
  type SortingState,
  type RowData,
} from '@tanstack/react-table'

import { ChevronRight } from '../icons.js'
import { cn } from '../lib/utils.js'
import {
  useTableDensity,
  type TableDensity,
} from '@/design-system/data/table-density'
import { TableDensityToggle } from '@/design-system/data/table-density-toggle'
import { Checkbox } from './checkbox.js'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './table.js'

/**
 * How a column shows in the phone row: `primary` is the leading content,
 * `meta` joins the muted line under it, `trailing` sits on the right, and
 * `hidden` is left out. Set it on a column as `meta: { mobile: 'hidden' }`;
 * without it the first column is primary, `status` and `actions` are trailing,
 * `select` is hidden and everything else is meta.
 */
type DataTableMobileRole = 'primary' | 'meta' | 'trailing' | 'hidden'

const ROW_PAD = 14
const MAX_META_VALUES = 2
const MAX_META_CANDIDATES = 6

function mobileRoleOf(
  column: { id: string; columnDef: { meta?: unknown } },
  isFirst: boolean
): DataTableMobileRole {
  const declared = (column.columnDef.meta as { mobile?: DataTableMobileRole })
    ?.mobile
  if (declared) return declared
  if (column.id === 'select') return 'hidden'
  if (column.id === 'status' || column.id === 'actions') return 'trailing'
  return isFirst ? 'primary' : 'meta'
}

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
    const frame = requestAnimationFrame(measure)
    if (typeof ResizeObserver === 'undefined') {
      return () => cancelAnimationFrame(frame)
    }
    const resize = new ResizeObserver(measure)
    resize.observe(rowElement)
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

interface DataTableProps<TData extends RowData> {
  columns: LegacyColumnDef<TData, unknown>[]
  data: TData[]
  onRowClick?: (row: TData) => void
  emptyState?: React.ReactNode
  className?: string
  rowClassName?: string | ((row: TData) => string)
  layout?: 'table' | 'grid'
  /** Comfortable 56px rows by default, or compact 42px rows (D04). */
  density?: TableDensity
  /** Show a persisted Comfortable / Compact switch in the toolbar. */
  densityKey?: string
  /** Card heading on the left of the toolbar row when `card` is enabled. */
  title?: React.ReactNode
  /** Pagination rendered below the table card. */
  pagination?: React.ReactNode
  /** Hold title, toolbar and table inside one card surface. */
  card?: boolean
  /** Optional toolbar content rendered above the table. */
  toolbar?: React.ReactNode
  /**
   * Prepend a checkbox column and enable row multi-selection.
   * Selected rows are reported via `onRowSelectionChange`.
   */
  enableRowSelection?: boolean
  /** Called whenever the row selection changes. */
  onRowSelectionChange?: (rows: TData[]) => void
}

function DataTable<TData extends RowData>({
  columns,
  data,
  onRowClick,
  emptyState,
  className,
  rowClassName,
  layout = 'table',
  density: densityProp = 'comfortable',
  densityKey,
  title,
  pagination,
  card = false,
  toolbar,
  enableRowSelection = false,
  onRowSelectionChange,
}: DataTableProps<TData>) {
  const [storedDensity, setStoredDensity] = useTableDensity(
    densityKey ?? '__default__',
    densityProp
  )
  const density = densityKey ? storedDensity : densityProp
  const densitySwitch = densityKey ? (
    <TableDensityToggle value={storedDensity} onChange={setStoredDensity} />
  ) : null
  const tools =
    toolbar || densitySwitch ? (
      <>
        {toolbar}
        {densitySwitch}
      </>
    ) : null

  const [sorting, setSorting] = React.useState<SortingState>([])
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({})

  const selectionColumn: LegacyColumnDef<TData, unknown> = React.useMemo(
    () =>
      ({
        id: 'select',
        enableSorting: false,
        enableHiding: false,
        size: 36,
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

  const resolvedColumns = React.useMemo(
    () => (enableRowSelection ? [selectionColumn, ...columns] : columns),
    [enableRowSelection, selectionColumn, columns]
  )

  const table = useLegacyTable<TData>({
    data,
    columns: resolvedColumns,
    state: {
      sorting,
      rowSelection,
    },
    enableRowSelection,
    onSortingChange: setSorting,
    onRowSelectionChange: (
      updater:
        | RowSelectionState
        | ((old: RowSelectionState) => RowSelectionState)
    ) => {
      const next =
        typeof updater === 'function' ? updater(rowSelection) : updater
      setRowSelection(next)
      if (onRowSelectionChange) {
        const selectedRows = data.filter((_, idx) => next[idx])
        onRowSelectionChange(selectedRows)
      }
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  })

  const body =
    layout === 'grid' ? (
      data.length === 0 && emptyState ? (
        <>{emptyState}</>
      ) : (
        <div
          className={cn(
            'grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3',
            className
          )}
        >
          {table.getRowModel().rows.map((row) => {
            const visibleCells = row
              .getVisibleCells()
              .filter((cell) => cell.column.id !== 'select')
            const firstCell = visibleCells[0]
            const otherCells = visibleCells.slice(1)

            return (
              <div
                key={row.id}
                className={cn(
                  'ds-card flex flex-col gap-4 p-5 transition-colors',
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
        <div className="max-sm:hidden">
          <Table density={density} phoneLayout="table" className={className}>
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const canSort = header.column.getCanSort()
                    return (
                      <TableHead
                        key={header.id}
                        className={cn(canSort && 'cursor-pointer select-none')}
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
              {table.getRowModel().rows.length === 0 && emptyState ? (
                <TableRow>
                  <TableCell
                    colSpan={table.getVisibleLeafColumns().length}
                    className="py-8"
                  >
                    {emptyState}
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    data-record-row={onRowClick ? 'true' : undefined}
                    data-state={row.getIsSelected() ? 'selected' : undefined}
                    className={cn(
                      onRowClick && 'cursor-pointer',
                      typeof rowClassName === 'function'
                        ? rowClassName(row.original as TData)
                        : rowClassName
                    )}
                    onClick={
                      onRowClick
                        ? () => onRowClick(row.original as TData)
                        : undefined
                    }
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        style={
                          cell.column.columnDef.size !== undefined
                            ? { width: cell.column.getSize() }
                            : undefined
                        }
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Phone: no headers, one compact list row per record. */}
        <div data-slot="data-table-rows" className="sm:hidden">
          {table.getRowModel().rows.length === 0 && emptyState ? (
            <div className="px-3.5 py-8">{emptyState}</div>
          ) : (
            <ul className="m-0 list-none p-0">
              {table.getRowModel().rows.map((row) => {
                const cells = row.getVisibleCells()
                const firstId = cells.find((c) => c.column.id !== 'select')
                  ?.column.id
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
                      onRowClick
                        ? () => onRowClick(row.original as TData)
                        : undefined
                    }
                  >
                    <div className="ds-mrow-lead">
                      {lead.map((cell) => (
                        <React.Fragment key={cell.id}>
                          {flexRender(
                            cell.column.columnDef.cell,
                            cell.getContext()
                          )}
                        </React.Fragment>
                      ))}
                    </div>
                    {meta.length > 0 ? (
                      <div className="ds-mrow-meta">
                        {meta.map((cell) => (
                          <span key={cell.id}>
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext()
                            )}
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
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext()
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    ) : null}
                    <ChevronRight
                      aria-hidden="true"
                      className="ds-mrow-chevron size-4"
                    />
                  </PhoneRow>
                )
              })}
            </ul>
          )}
        </div>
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
        data-slot="data-table-card"
        className="ds-card py-card flex flex-col gap-4"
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
        <div className="px-card max-sm:px-0">{body}</div>
      </section>
      {pagination ? (
        <div data-slot="data-table-pagination" className="mt-3">
          {pagination}
        </div>
      ) : null}
    </>
  )
}

export { DataTable, type DataTableProps, type DataTableMobileRole }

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

import type { ViewPreference } from '@/lib/personalization/views'
import { cn } from '@/lib/utils'
import { ChevronRight } from '@/components/ui/icons'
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
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './table'

interface DataTableProps<TData extends RowData> {
  columns: LegacyColumnDef<TData, unknown>[]
  data: TData[]
  onRowClick?: (row: TData) => void
  emptyState?: React.ReactNode
  className?: string
  rowClassName?: string | ((row: TData) => string)
  layout?: 'table' | 'grid'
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
  const declared = (column.columnDef.meta as { mobile?: DataTableMobileRole })
    ?.mobile
  if (declared) return declared
  if (column.id === 'select') return 'hidden'
  if (column.id === 'status' || column.id === 'actions') return 'trailing'
  return isFirst ? 'primary' : 'meta'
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
  emptyState,
  className,
  rowClassName,
  layout = 'table',
  toolbar,
  enableRowSelection = false,
  onRowSelectionChange,
  title,
  pagination,
  card = false,
  density: densityProp = 'comfortable',
  densityPreference,
}: DataTableProps<TData>) {
  const [storedDensity, setStoredDensity] = React.useState(() =>
    densityFromPreference(densityPreference?.initial)
  )
  const density = densityPreference ? storedDensity : densityProp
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
        RowSelectionState | ((old: RowSelectionState) => RowSelectionState)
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
          data-console-ds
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
        <div className="max-md:hidden">
          <Table className={className} density={density}>
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => {
                    const canSort = header.column.getCanSort()
                    return (
                      <TableHead
                        key={header.id}
                        className={
                          canSort ? 'cursor-pointer select-none' : undefined
                        }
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

        {/* Phone: no headers, one compact row per record. */}
        <div data-slot="data-table-rows" className="md:hidden">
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

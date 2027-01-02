import type { ResourceViewsDefinition } from '@876/projects/views'

import { cn } from '@/lib/utils'
import { Skeleton } from './skeleton'

/**
 * One column of a {@link DataTableSkeleton}. `label` is the real header text so
 * the skeleton shows the same columns the loaded table will — the header row is
 * never a placeholder.
 */
type DataTableSkeletonColumn = {
  /** Header text. Rendered verbatim, matching the loaded table's header. */
  label: string
  /** Fixed column width, e.g. `'36px'`. Omit to let the column flex. */
  width?: string
  /** Renders the header text for screen readers only (avatar/action columns). */
  srOnly?: boolean
  /**
   * Shape of the placeholder in each body cell. `text` is a plain bar,
   * `avatar` pairs a round swatch with a bar, `badge` is a short pill.
   */
  cell?: 'text' | 'avatar' | 'badge'
  /** Width of the placeholder bar. Defaults to a per-`cell` sensible value. */
  cellWidth?: string
}

const CELL_DEFAULT_WIDTH: Record<
  NonNullable<DataTableSkeletonColumn['cell']>,
  string
> = {
  text: '70%',
  avatar: '60%',
  badge: '4.5rem',
}

const MAX_LOADING_ROWS = 7

/** The columns a list's view shows, with the labels and widths its table uses. */
function viewSkeletonColumns(
  resource: ResourceViewsDefinition,
  columnIds: readonly string[] = resource.columns
    .filter((column) => column.defaultVisible)
    .map((column) => column.id)
): DataTableSkeletonColumn[] {
  return columnIds.flatMap((id) => {
    const column = resource.columnsById[id]
    return column
      ? {
          label: column.label,
          width: column.width === undefined ? undefined : `${column.width}px`,
        }
      : []
  })
}

function SkeletonCell({ column }: { column: DataTableSkeletonColumn }) {
  const kind = column.cell ?? 'text'
  const width = column.cellWidth ?? CELL_DEFAULT_WIDTH[kind]

  if (kind === 'avatar') {
    return (
      <span className="flex items-center gap-3">
        <Skeleton className="rounded-pill size-8 shrink-0" />
        <Skeleton className="h-4" style={{ width }} />
      </span>
    )
  }

  if (kind === 'badge') {
    return <Skeleton className="h-control-xs rounded-pill" style={{ width }} />
  }

  return <Skeleton className="h-4" style={{ width }} />
}

/**
 * Placeholder for a {@link DataTable} that has not loaded yet.
 *
 * Renders the real header row — same `.ds-table` markup, same column labels —
 * with pulsing body cells in the real row height, so a list page can paint its
 * toolbar and table chrome immediately while the rows stream in behind a
 * `<Suspense>` boundary. Use the identical column set in the route's
 * `loading.tsx` and in the page's Suspense fallback so a hard load and a client
 * navigation show the same shell.
 *
 * This is a Server Component and ships **no** JavaScript, which is why it
 * inlines the plain `table` elements and their classes rather than importing
 * the `Table` primitives from `./table`. Those are marked `'use client'`, so
 * importing them here would open a Client Component boundary inside every
 * `loading.tsx`. Keep the markup below in sync with `./table` by hand.
 *
 * @example
 * const COLUMNS: DataTableSkeletonColumn[] = [
 *   { label: 'Name', cell: 'avatar' },
 *   { label: 'Email' },
 *   { label: 'Status', cell: 'badge' },
 * ]
 *
 * <Suspense fallback={<DataTableSkeleton columns={COLUMNS} />}>
 *   <UsersTableData />
 * </Suspense>
 *
 * A list that runs on a view passes `resource` and the active `columnIds`
 * instead of `columns`.
 */
function DataTableSkeleton({
  columns: givenColumns,
  resource,
  columnIds,
  rows = MAX_LOADING_ROWS,
  card = true,
  surface,
  className,
}: (
  | { columns: DataTableSkeletonColumn[]; resource?: never; columnIds?: never }
  | {
      columns?: never
      /** A list that runs on a view: its definition names the columns. */
      resource: ResourceViewsDefinition
      /** The active columns; the resource's default ones when left out. */
      columnIds?: readonly string[]
    }
) & {
  /** Number of placeholder rows. Capped at 7. */
  rows?: number
  /** Wrap in the card surface, as loaded tables are. */
  card?: boolean
  /** `page` on a list page, as the loaded table's card is marked. */
  surface?: 'page'
  className?: string
}) {
  const columns = givenColumns ?? viewSkeletonColumns(resource, columnIds)
  const loadingRows = Math.min(rows, MAX_LOADING_ROWS)

  const table = (
    <div
      data-console-ds
      data-slot="table-container"
      aria-hidden="true"
      className="ds-table-wrap relative mx-(--console-table-inset) w-auto max-md:hidden"
    >
      <table
        data-slot="table"
        className="ds-table pointer-events-none caption-bottom"
      >
        <thead data-slot="table-header">
          <tr data-slot="table-row">
            {columns.map((column) => (
              <th
                key={column.label}
                data-slot="table-head"
                className="text-left align-middle whitespace-nowrap"
                style={column.width ? { width: column.width } : undefined}
              >
                {column.srOnly ? (
                  <span className="sr-only">{column.label}</span>
                ) : (
                  column.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody data-slot="table-body">
          {Array.from({ length: loadingRows }, (_, rowIndex) => (
            <tr key={rowIndex} data-slot="table-row">
              {columns.map((column) => (
                <td
                  key={column.label}
                  data-slot="table-cell"
                  className="align-middle whitespace-nowrap"
                  style={column.width ? { width: column.width } : undefined}
                >
                  <SkeletonCell column={column} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  // Phone: the same compact rows the loaded list uses, no header.
  const first = columns[0]
  const phoneRows = (
    <ul
      aria-hidden="true"
      data-slot="data-table-rows"
      className="m-0 list-none p-0 md:hidden"
    >
      {Array.from({ length: loadingRows }, (_, rowIndex) => (
        <li key={rowIndex} className="ds-mrow pointer-events-none">
          <span className="flex items-center gap-3">
            {first?.cell === 'avatar' ? (
              <Skeleton className="rounded-pill size-8 shrink-0" />
            ) : null}
            <Skeleton className="h-4 w-1/2" />
          </span>
          <Skeleton className="col-start-1 mt-1 h-3.5 w-2/3" />
        </li>
      ))}
    </ul>
  )

  if (!card)
    return (
      <div className={className}>
        {table}
        {phoneRows}
      </div>
    )

  return (
    <div
      data-console-ds
      data-list-surface={surface === 'page' ? '' : undefined}
      className={cn(
        'bg-panel border-line rounded-card overflow-hidden border pb-2',
        className
      )}
    >
      {table}
      {phoneRows}
    </div>
  )
}

export { DataTableSkeleton, type DataTableSkeletonColumn }

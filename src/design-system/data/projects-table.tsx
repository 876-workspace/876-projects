import type { ReactNode } from 'react'
import { cn } from '../../lib/utils.js'
import type { TableDensity } from './table-density.js'

/**
 * Quiet Projects table shell: subtle headers, hairline separators, comfortable
 * 56px rows by default (with compact 42px option, D04). Rows are route-specific
 * JSX; this owns the table, head, empty, and loading presentations.
 */
export function ProjectsTable({
  columns,
  children,
  caption,
  footer,
  density = 'comfortable',
  phoneLayout = 'rows',
}: {
  columns: ReadonlyArray<{
    key: string
    header: ReactNode
    className?: string
    ariaLabel?: string
  }>
  children: ReactNode
  caption?: string
  footer?: ReactNode
  density?: TableDensity
  /** Phone layout: stacked list rows by default, or `table` for 2D grids. */
  phoneLayout?: 'rows' | 'table'
}) {
  return (
    <table
      className="projects-table"
      data-density={density === 'compact' ? 'compact' : undefined}
      data-phone={phoneLayout === 'table' ? 'table' : undefined}
    >
      {caption ? <caption className="sr-only">{caption}</caption> : null}
      <thead>
        <tr>
          {columns.map((column) => (
            <th
              key={column.key}
              scope="col"
              className={column.className}
              aria-label={column.ariaLabel}
            >
              {column.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
      {footer ? <tfoot>{footer}</tfoot> : null}
    </table>
  )
}

export function ProjectsTableEmpty({
  colSpan,
  title,
  description,
  action,
}: {
  colSpan: number
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <tr>
      <td colSpan={colSpan}>
        <div className="flex flex-col items-center gap-1.5 px-6 py-10 text-center">
          <p className="text-fg text-body font-medium">{title}</p>
          {description ? (
            <p className="text-fg-muted text-small max-w-sm">{description}</p>
          ) : null}
          {action ? <div className="mt-3">{action}</div> : null}
        </div>
      </td>
    </tr>
  )
}

export function ProjectsTableSkeleton({
  rows,
  columns,
}: {
  rows: number
  columns: number
}) {
  const count = Math.min(rows, 8)
  return (
    <div aria-hidden="true">
      <div className="hidden px-4 py-1 sm:block">
        <div className="border-divider flex h-10 items-center gap-4 border-b">
          {Array.from({ length: columns }, (_, column) => (
            <div
              key={column}
              className={cn(
                'bg-fg/[0.05] h-2.5 animate-pulse rounded',
                column === 0 ? 'w-1/4' : 'w-16'
              )}
            />
          ))}
        </div>
        {Array.from({ length: count }, (_, row) => (
          <div
            key={row}
            className="border-divider flex h-14 items-center gap-4 border-b last:border-b-0"
          >
            <div className="bg-fg/[0.07] h-3.5 w-1/4 animate-pulse rounded" />
            {Array.from({ length: Math.max(0, columns - 1) }, (_, column) => (
              <div
                key={column}
                className={cn(
                  'bg-fg/[0.06] h-3 animate-pulse rounded',
                  column === 0 ? 'w-16' : 'w-24'
                )}
              />
            ))}
          </div>
        ))}
      </div>
      <ul className="m-0 list-none p-0 sm:hidden">
        {Array.from({ length: Math.min(count, 5) }, (_, row) => (
          <li key={row} className="ds-mrow pointer-events-none">
            <div className="bg-fg/[0.07] h-4 w-1/2 animate-pulse rounded" />
            <div className="bg-fg/[0.05] col-start-1 mt-1.5 h-3 w-2/3 animate-pulse rounded" />
          </li>
        ))}
      </ul>
    </div>
  )
}

import type { ReactNode } from 'react'
import { cn } from '../../lib/utils.js'

/**
 * Quiet Projects table shell: subtle headers, hairline separators, compact
 * rows. Rows are route-specific JSX; this owns the table, head, empty, and
 * loading presentations.
 */
export function ProjectsTable({
  columns,
  children,
  caption,
  footer,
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
}) {
  return (
    <table className="projects-table">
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
        <div className="flex flex-col items-center gap-1 px-4 py-10 text-center">
          <p className="text-fg text-small font-medium">{title}</p>
          {description ? (
            <p className="text-fg-muted text-caption max-w-sm">{description}</p>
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
  return (
    <div aria-hidden="true" className="px-2.5 py-1">
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          className="border-line flex h-12 items-center gap-3 border-b last:border-b-0"
        >
          <div className="bg-fg/[0.06] h-3 w-1/4 animate-pulse rounded" />
          {Array.from({ length: columns - 1 }, (_, column) => (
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
  )
}

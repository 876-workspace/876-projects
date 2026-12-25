'use client'

import * as React from 'react'
import type { LegacyColumn } from '@tanstack/react-table/legacy'
import type { RowData } from '@tanstack/react-table'

import { cn } from '@/lib/utils'
import { ChevronUp, ChevronDown, ChevronsUpDown } from '@/components/ui/icons'

interface DataTableColumnHeaderProps<
  TData extends RowData,
  TValue,
> extends React.HTMLAttributes<HTMLDivElement> {
  column: LegacyColumn<TData, TValue>
  title: string
  /** Optional small leading icon for dense grid column headers (f05.png). */
  icon?: React.ReactNode
  /** Alignment for numeric right-aligned columns. */
  align?: 'left' | 'right'
}

/**
 * Sortable column header for use inside a TanStack Table `ColumnDef`.
 *
 * Renders the column label as quiet header text with a sort direction icon.
 * The icon only appears at rest once the column is sorted; an idle column
 * shows it on hover or focus. Columns where `column.getCanSort()` is `false`
 * render a plain `<span>`.
 *
 * @example
 * const columns: ColumnDef<User>[] = [
 *   {
 *     accessorKey: 'name',
 *     header: ({ column }) => (
 *       <DataTableColumnHeader column={column} title="Name" />
 *     ),
 *   },
 * ]
 */
function DataTableColumnHeader<TData extends RowData, TValue>({
  column,
  title,
  icon,
  align = 'left',
  className,
}: DataTableColumnHeaderProps<TData, TValue>) {
  const iconNode = icon ? (
    <span
      aria-hidden="true"
      className="text-fg-faint inline-flex shrink-0 items-center [&>svg]:size-3.5"
    >
      {icon}
    </span>
  ) : null

  if (!column.getCanSort())
    return (
      <div
        data-console-ds
        className={cn(
          'flex items-center gap-1.5',
          align === 'right' && 'justify-end',
          className
        )}
      >
        {iconNode}
        <span>{title}</span>
      </div>
    )

  const sorted = column.getIsSorted()
  const toggleSorting = column.getToggleSortingHandler()

  return (
    <div
      data-console-ds
      className={cn(
        'flex items-center space-x-2',
        align === 'right' && 'justify-end',
        className
      )}
    >
      <button
        type="button"
        className={cn(
          'group/sort text-fg-muted hover:text-fg rounded-control [font:inherit] [letter-spacing:inherit] [text-transform:inherit] inline-flex h-8 cursor-pointer items-center gap-1.5 px-2 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
          align === 'right' ? '-mr-2' : '-ml-2'
        )}
        onClick={(event) => {
          event.stopPropagation()
          toggleSorting?.(event)
        }}
      >
        {iconNode}
        <span>{title}</span>
        {sorted === 'desc' ? (
          <ChevronDown className="size-3.5" />
        ) : sorted === 'asc' ? (
          <ChevronUp className="size-3.5" />
        ) : (
          // An unsorted column only hints that it can sort on hover or focus;
          // a chevron pair on every header at rest reads as noise.
          <ChevronsUpDown
            aria-hidden
            className="size-3.5 opacity-0 transition-opacity group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100"
          />
        )}
      </button>
    </div>
  )
}

export { DataTableColumnHeader, type DataTableColumnHeaderProps }

'use client'

import * as React from 'react'
import type { LegacyColumn } from '@tanstack/react-table/legacy'
import type { RowData } from '@tanstack/react-table'

import { cn } from '../lib/utils.js'
import { ChevronUp, ChevronDown, ChevronsUpDown } from '../icons.js'

interface DataTableColumnHeaderProps<
  TData extends RowData,
  TValue,
> extends React.HTMLAttributes<HTMLDivElement> {
  column: LegacyColumn<TData, TValue>
  title: string
}

/**
 * Sortable column header for use inside a TanStack Table `ColumnDef`.
 *
 * Renders the column label as quiet header text with a sort direction icon.
 * The icon only appears at rest once the column is sorted; an idle column
 * shows it on hover or focus. Columns where `column.getCanSort()` is `false`
 * render a plain `<span>`.
 */
function DataTableColumnHeader<TData extends RowData, TValue>({
  column,
  title,
  className,
}: DataTableColumnHeaderProps<TData, TValue>) {
  if (!column.getCanSort())
    return (
      <div className={cn('flex items-center space-x-2', className)}>
        <span>{title}</span>
      </div>
    )

  const sorted = column.getIsSorted()
  const toggleSorting = column.getToggleSortingHandler()

  return (
    <div className={cn('flex items-center space-x-2', className)}>
      <button
        type="button"
        className="group/sort text-small text-fg-muted hover:text-fg rounded-control -ml-2 inline-flex h-8 items-center gap-1 px-2 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--projects-focus)"
        onClick={(event) => {
          event.stopPropagation()
          toggleSorting?.(event)
        }}
      >
        <span>{title}</span>
        {sorted === 'desc' ? (
          <ChevronDown className="size-3.5" />
        ) : sorted === 'asc' ? (
          <ChevronUp className="size-3.5" />
        ) : (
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

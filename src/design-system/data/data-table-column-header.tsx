'use client'

import * as React from 'react'
import type { LegacyColumn } from '@tanstack/react-table/legacy'
import type { RowData } from '@tanstack/react-table'

import { cn } from '@/lib/utils'
import { ChevronUp, ChevronDown, ChevronsUpDown } from '@/components/ui/icons'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'

/** What a column's menu can do to the page's view. An action left out is not offered. */
interface ViewColumnActions {
  sorted: 'asc' | 'desc' | false
  onSort?: (direction: 'asc' | 'desc') => void
  onClearSort?: () => void
  onFilter?: () => void
  onGroup?: () => void
  pinned: boolean
  onTogglePin: () => void
  onMoveLeft?: () => void
  onMoveRight?: () => void
  onHide?: () => void
}

interface DataTableColumnHeaderProps<
  TData extends RowData,
  TValue,
> extends React.HTMLAttributes<HTMLDivElement> {
  column: LegacyColumn<TData, TValue>
  title: string
  /** Optional small leading icon. */
  icon?: React.ReactNode
  /** Alignment for numeric right-aligned columns. */
  align?: 'left' | 'right'
  /** Set on a list that runs on a view: adds the column menu. */
  view?: ViewColumnActions
}

/**
 * Column header for use inside a TanStack Table `ColumnDef`.
 *
 * Renders the column label as quiet header text with a sort direction icon.
 * The icon only appears at rest once the column is sorted; an idle column
 * shows it on hover or focus. A column that cannot sort renders plain text.
 * With `view`, a menu beside the label sorts, filters, groups, pins, moves and
 * hides the column.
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
  view,
}: DataTableColumnHeaderProps<TData, TValue>) {
  const canSort = view ? Boolean(view.onSort) : column.getCanSort()
  const sorted = view ? view.sorted : column.getIsSorted()
  const toggleSorting = column.getToggleSortingHandler()
  const right = align === 'right'
  const label = (
    <>
      {icon ? (
        <span
          aria-hidden="true"
          className="text-fg-faint inline-flex shrink-0 items-center [&>svg]:size-3.5"
        >
          {icon}
        </span>
      ) : null}
      <span className={cn(view && 'truncate')}>{title}</span>
    </>
  )

  return (
    <div
      data-console-ds
      className={cn(
        'relative flex min-w-0 items-center gap-1',
        right && 'justify-end',
        className
      )}
    >
      {canSort ? (
        <button
          type="button"
          className={cn(
            'group/sort text-fg-muted hover:text-fg rounded-control inline-flex h-8 min-w-0 cursor-pointer items-center gap-1.5 px-2 [letter-spacing:inherit] [text-transform:inherit] transition-colors outline-none [font:inherit] focus-visible:ring-2 focus-visible:ring-(--console-focus)',
            right && !view ? '-mr-2' : '-ml-2'
          )}
          onClick={(event) => {
            event.stopPropagation()
            if (view?.onSort) view.onSort(sorted === 'asc' ? 'desc' : 'asc')
            else toggleSorting?.(event)
          }}
        >
          {label}
          {sorted === 'desc' ? (
            <ChevronDown className="size-3.5 shrink-0" />
          ) : sorted === 'asc' ? (
            <ChevronUp className="size-3.5 shrink-0" />
          ) : !view ? (
            // An unsorted column only hints that it can sort on hover or focus;
            // a chevron pair on every header at rest reads as noise.
            <ChevronsUpDown
              aria-hidden
              className="size-3.5 opacity-0 transition-opacity group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100"
            />
          ) : null}
        </button>
      ) : (
        <span className="inline-flex min-w-0 items-center gap-1.5">
          {label}
        </span>
      )}
      {view ? <ColumnMenu title={title} view={view} right={right} /> : null}
    </div>
  )
}

function ColumnMenu({
  title,
  view,
  right,
}: {
  title: string
  view: ViewColumnActions
  right: boolean
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${title} column menu`}
        // It floats over the header's edge until it is wanted, so a column is
        // only as wide as its name. Touch has no hover, so it keeps its place.
        className={cn(
          'text-fg-muted bg-panel hover:bg-hover hover:text-fg rounded-control absolute top-1/2 inline-flex size-7 shrink-0 -translate-y-1/2 items-center justify-center opacity-0 transition-opacity duration-150 outline-none group-hover/table-column:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-(--console-focus) data-popup-open:opacity-100 [@media(hover:none)]:static [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100',
          right ? '-left-2' : '-right-2'
        )}
      >
        <ChevronDown aria-hidden="true" className="size-3.5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {view.onSort ? (
          <>
            <DropdownMenuItem onClick={() => view.onSort?.('asc')}>
              Sort ascending
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => view.onSort?.('desc')}>
              Sort descending
            </DropdownMenuItem>
          </>
        ) : null}
        {view.onClearSort ? (
          <DropdownMenuItem onClick={view.onClearSort}>
            Clear sort
          </DropdownMenuItem>
        ) : null}
        {view.onFilter ? (
          <DropdownMenuItem onClick={view.onFilter}>
            Filter by this field
          </DropdownMenuItem>
        ) : null}
        {view.onGroup ? (
          <DropdownMenuItem onClick={view.onGroup}>
            Group by this field
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={view.onTogglePin}>
          {view.pinned ? 'Unpin' : 'Pin to left'}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!view.onMoveLeft} onClick={view.onMoveLeft}>
          Move left
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!view.onMoveRight}
          onClick={view.onMoveRight}
        >
          Move right
        </DropdownMenuItem>
        {view.onHide ? (
          <DropdownMenuItem onClick={view.onHide}>Hide field</DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export {
  DataTableColumnHeader,
  type DataTableColumnHeaderProps,
  type ViewColumnActions,
}

'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'

import type { TableDensity } from './table-density'

/**
 * The table recipe lives in `.ds-table` (components.css): quiet head, painted
 * hairline dividers, and a hovered or selected row that lifts into a white
 * tile. The container is the scrolling `.ds-table-wrap`, inset so the tile sits
 * one step inside the card's padding, as in the reference. Rows are
 * comfortable (56px) unless `density="compact"`.
 */
function Table({
  className,
  containerClassName,
  density = 'comfortable',
  ...props
}: React.ComponentProps<'table'> & {
  density?: TableDensity
  containerClassName?: string
}) {
  return (
    <div
      data-console-ds
      data-slot="table-container"
      className={cn(
        'ds-table-wrap relative mx-(--console-table-inset) w-auto',
        containerClassName
      )}
    >
      <table
        data-slot="table"
        data-density={density}
        className={cn('ds-table caption-bottom', className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
  return <thead data-slot="table-header" className={className} {...props} />
}

function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  return <tbody data-slot="table-body" className={className} {...props} />
}

function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn('text-fg font-medium', className)}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<'tr'>) {
  return (
    <tr
      data-slot="table-row"
      className={cn('has-aria-expanded:[&>td]:bg-raised', className)}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        'text-left align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0',
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        'align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0',
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<'caption'>) {
  return (
    <caption
      data-slot="table-caption"
      className={cn('text-fg-muted text-small mt-4', className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}

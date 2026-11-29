'use client'

import * as React from 'react'

import { cn } from '../lib/utils.js'
import type { TableDensity } from '@/design-system/data/table-density'

function Table({
  className,
  density = 'comfortable',
  phoneLayout = 'rows',
  ...props
}: React.ComponentProps<'table'> & {
  density?: TableDensity
  /** Phone layout: stacked list rows by default, or `table` for 2D grids. */
  phoneLayout?: 'rows' | 'table'
}) {
  return (
    <div
      data-slot="table-container"
      className="ds-table-wrap relative w-auto"
    >
      <table
        data-slot="table"
        data-density={density === 'compact' ? 'compact' : undefined}
        data-phone={phoneLayout === 'table' ? 'table' : undefined}
        className={cn('ds-table caption-bottom', className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<'thead'>) {
  return (
    <thead
      data-slot="table-header"
      className={cn(className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  return (
    <tbody
      data-slot="table-body"
      className={cn(className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        'bg-filled/50 border-line border-t font-medium [&>tr]:last:border-b-0',
        className
      )}
      {...props}
    />
  )
}

function TableRow({
  className,
  onClick,
  ...props
}: React.ComponentProps<'tr'>) {
  return (
    <tr
      data-slot="table-row"
      data-record-row={onClick ? 'true' : undefined}
      className={cn(
        'has-aria-expanded:[&>td]:bg-raised transition-colors',
        className
      )}
      onClick={onClick}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        'text-fg-muted text-left align-middle font-normal whitespace-nowrap [&:has([role=checkbox])]:pr-0',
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

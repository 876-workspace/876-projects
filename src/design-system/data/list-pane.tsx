'use client'

import * as React from 'react'
import Link from 'next/link'

import { cn } from '@/lib/utils'

/**
 * The condensed list that a `ListDetailShell`'s list column collapses into
 * once a record opens beside it.
 *
 * Every section's sidebar list is the same object: a titled card, a scrolling
 * body, and rows that link to a record and mark the open one. Only the row
 * content differs, which is what `ListPaneItem`'s slots are for. The open row
 * takes the accent: a soft blue tile with a blue edge.
 *
 * ```tsx
 * <ListPane>
 *   <ListPaneHeader>Customers</ListPaneHeader>
 *   <ListPaneBody>
 *     {rows.length === 0 ? (
 *       <ListPaneEmpty>No customers yet</ListPaneEmpty>
 *     ) : (
 *       rows.map((row) => (
 *         <ListPaneItem
 *           key={row.id}
 *           href={`/customers/${row.id}`}
 *           selected={row.id === selectedId}
 *           label={`View customer ${row.name}`}
 *           leading={<CustomerAvatar name={row.name} className="size-9" />}
 *           title={row.name}
 *           subtitle={row.email}
 *           trailing={row.archived ? <Badge>Archived</Badge> : null}
 *         />
 *       ))
 *     )}
 *   </ListPaneBody>
 * </ListPane>
 * ```
 */
function ListPane({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-console-ds
      data-slot="list-pane"
      className={cn(
        'bg-panel border-line rounded-card flex min-w-0 flex-col overflow-hidden border',
        className
      )}
      {...props}
    />
  )
}

/** The pane's title bar. Name the collection, not the open record. */
function ListPaneHeader({
  className,
  ...props
}: React.ComponentProps<'header'>) {
  return (
    <header
      data-slot="list-pane-header"
      className={cn('text-heading text-fg shrink-0 px-5 pt-5 pb-3', className)}
      {...props}
    />
  )
}

/**
 * The row region.
 *
 * Deliberately **not** `overscroll-contain` — see the note on
 * `DetailCardBody`. A pane inside the page must let the wheel reach the page
 * once the pane is at its bounds.
 */
function ListPaneBody({ className, ...props }: React.ComponentProps<'ul'>) {
  return (
    <ul
      data-slot="list-pane-body"
      className={cn('min-w-0 flex-1 p-2', className)}
      {...props}
    />
  )
}

/** Shown in place of rows when the collection is empty. */
function ListPaneEmpty({ className, ...props }: React.ComponentProps<'li'>) {
  return (
    <li
      data-slot="list-pane-empty"
      className={cn(
        'text-small text-fg-muted px-4 py-8 text-center',
        className
      )}
      {...props}
    />
  )
}

type ListPaneItemProps = {
  href: string
  /** Marks the record currently open in the detail column. */
  selected?: boolean
  /** Accessible name for the row link — say what opens, e.g. "View invoice 1042". */
  label?: string
  /** Avatar, icon, or status dot. */
  leading?: React.ReactNode
  /** The row subject. One line, truncated. */
  title: React.ReactNode
  /** Supporting line under the title. */
  subtitle?: React.ReactNode
  /** Right-aligned amount, badge, or date. */
  trailing?: React.ReactNode
  className?: string
}

/**
 * One row. The whole row is the link, so a click anywhere in it opens the
 * record and keyboard focus lands on a single target.
 */
function ListPaneItem({
  href,
  selected = false,
  label,
  leading,
  title,
  subtitle,
  trailing,
  className,
}: ListPaneItemProps) {
  return (
    <li data-slot="list-pane-item">
      <Link
        href={href}
        aria-label={label}
        aria-current={selected ? 'true' : undefined}
        data-state={selected ? 'selected' : undefined}
        className={cn(
          'rounded-row flex min-h-16 items-center gap-3 px-3 py-2 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
          selected
            ? 'bg-accent-soft ring-accent-line ring-1 ring-inset'
            : 'hover:bg-hover',
          className
        )}
      >
        {leading ? <span className="shrink-0">{leading}</span> : null}

        <span className="min-w-0 flex-1">
          <span className="text-body text-fg block truncate font-medium">
            {title}
          </span>
          {subtitle ? (
            <span className="text-small text-fg-muted block truncate">
              {subtitle}
            </span>
          ) : null}
        </span>

        {trailing ? (
          <span className="text-small text-fg-muted shrink-0">{trailing}</span>
        ) : null}
      </Link>
    </li>
  )
}

export { ListPane, ListPaneHeader, ListPaneBody, ListPaneEmpty, ListPaneItem }

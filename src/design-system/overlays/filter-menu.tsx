'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'

import { XMarkIcon } from '@/components/ui/icons'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/design-system/overlays/popover'
import { Button } from '@/design-system/primitives/button'
import { cn } from '@/lib/utils'

/*
 * The controls of a page that is not a record list, such as a calendar or a
 * report. A record list filters with its views.
 */

/** A header button that opens a small panel of controls. */
export function MenuButton({
  label,
  count,
  align = 'end',
  contentClassName,
  children,
}: {
  label: string
  /** How many choices differ from the default. */
  count?: number
  align?: 'start' | 'center' | 'end'
  contentClassName?: string
  children: ReactNode
}) {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" size="sm" />}>
        {label}
        {count ? (
          <span className="text-fg-muted tabular-nums">· {count}</span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align={align}
        className={cn(
          'max-h-[75svh] w-[min(22rem,calc(100vw-2rem))] overflow-y-auto p-3.5',
          contentClassName
        )}
      >
        {children}
      </PopoverContent>
    </Popover>
  )
}

/** The Filter button, with its fields and a way to clear them. */
export function FilterMenu({
  activeCount,
  onClear,
  clearHref,
  children,
}: {
  activeCount: number
  onClear?: () => void
  clearHref?: string
  children: ReactNode
}) {
  return (
    <MenuButton label="Filter" count={activeCount}>
      <div className="flex flex-col gap-3">
        {children}
        {activeCount > 0 && (clearHref || onClear) ? (
          <div className="border-line flex justify-end border-t pt-2.5">
            <ClearControl href={clearHref} onClear={onClear}>
              Clear filters
            </ClearControl>
          </div>
        ) : null}
      </div>
    </MenuButton>
  )
}

export function FilterField({
  label,
  htmlFor,
  children,
}: {
  label: string
  htmlFor?: string
  children: ReactNode
}) {
  return (
    <label htmlFor={htmlFor} className="flex flex-col gap-1">
      <span className="text-fg-muted text-caption font-medium">{label}</span>
      {children}
    </label>
  )
}

export type AppliedFilter = {
  id: string
  field: string
  value: string
  removeHref?: string
  onRemove?: () => void
}

const REMOVE_CLASS =
  'text-fg-muted hover:text-fg hover:bg-hover inline-flex size-5 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)'

/** The filters in use, each with its own way out. */
export function AppliedFilters({
  filters,
  clearHref,
  onClearAll,
}: {
  filters: readonly AppliedFilter[]
  clearHref?: string
  onClearAll?: () => void
}) {
  if (filters.length === 0) return null

  return (
    <div
      data-slot="applied-filters"
      className="flex flex-wrap items-center gap-1.5"
    >
      {filters.map((filter) => {
        const removeLabel = `Remove ${filter.field.toLowerCase()} filter`
        return (
          <span
            key={filter.id}
            className="border-line bg-raised text-small rounded-pill inline-flex h-(--console-control-sm) w-fit shrink-0 items-center gap-1.5 border pr-1.5 pl-3 whitespace-nowrap"
          >
            <span className="text-fg-muted">{filter.field}</span>
            <span className="text-fg font-medium">{filter.value}</span>
            {filter.removeHref ? (
              <Link
                href={filter.removeHref}
                aria-label={removeLabel}
                className={REMOVE_CLASS}
              >
                <XMarkIcon className="size-3" aria-hidden="true" />
              </Link>
            ) : (
              <button
                type="button"
                onClick={filter.onRemove}
                aria-label={removeLabel}
                className={REMOVE_CLASS}
              >
                <XMarkIcon className="size-3" aria-hidden="true" />
              </button>
            )}
          </span>
        )
      })}
      <ClearControl href={clearHref} onClear={onClearAll}>
        Clear all
      </ClearControl>
    </div>
  )
}

function ClearControl({
  href,
  onClear,
  children,
}: {
  href?: string
  onClear?: () => void
  children: string
}) {
  const className =
    'text-fg-muted hover:text-fg text-caption cursor-pointer font-medium underline-offset-4 hover:underline'
  if (href)
    return (
      <Link href={href} className={className}>
        {children}
      </Link>
    )
  return onClear ? (
    <button type="button" onClick={onClear} className={className}>
      {children}
    </button>
  ) : null
}

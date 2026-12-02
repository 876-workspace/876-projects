'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'

import { LayoutGrid, ListBullet, TableIcon } from '../icons.js'
import { cn } from '../lib/utils.js'
import { ALL_LIST_VIEWS, type ListView } from '../lib/list-view.js'

// Type-only re-export — erased at compile time, so it does not trip the
// client-reference restriction that applies to `resolveListView` (a value).
export type { ListView } from '../lib/list-view.js'

const VIEW_ICONS: Record<ListView, typeof TableIcon> = {
  table: TableIcon,
  list: ListBullet,
  cards: LayoutGrid,
  grid: TableIcon,
}

const VIEW_LABELS: Record<ListView, string> = {
  table: 'Table view',
  list: 'List view',
  cards: 'Cards view',
  grid: 'Grid view',
}

export type ListViewSwitcherProps = {
  /** Current view, resolved server-side from `?view=` (default `'table'`). */
  value: ListView
  /** Which views this list actually supports, in display order. */
  options?: readonly ListView[]
  /** URL query param name. Defaults to `'view'`. */
  paramKey?: string
  className?: string
}

/**
 * Table / List / Cards switcher for a Console list page. Plain string props
 * only — no function props — because a server component resolves `value`
 * from `searchParams` (via `resolveListView` in `local UI/lib/list-view`) and
 * passes it straight in; this component owns the URL write itself, the same
 * shape as `StatusFilterHeading`.
 *
 * Navigates with `<Link>`, not an imperative `router.replace()` call — this
 * matches `StatusFilterHeading` and `CursorPagination`, the two other
 * URL-driven filter controls in this codebase. An imperative `router.replace`
 * from a plain button click does not reliably invalidate Next's client
 * Router Cache for a query-only change, which made the pressed view never
 * actually swap the rendered list even though the URL updated.
 *
 * Import `ListView`/`resolveListView` from `local UI/lib/list-view`, not from
 * this module — every export of a `'use client'` file is a client reference
 * at the framework boundary, so a server component calling a plain function
 * re-exported from here throws at runtime.
 */
export function ListViewSwitcher({
  value,
  options = ALL_LIST_VIEWS,
  paramKey = 'view',
  className,
}: ListViewSwitcherProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  function hrefFor(view: ListView): string {
    const params = new URLSearchParams(searchParams.toString())
    if (view === 'table') params.delete(paramKey)
    else params.set(paramKey, view)

    const next = params.toString()
    return next ? `${pathname}?${next}` : pathname
  }

  return (
    <div
      role="group"
      aria-label="List view"
      className={cn(
        'border-input bg-background inline-flex h-9 shrink-0 items-center gap-0.5 rounded-md border p-0.5',
        className
      )}
    >
      {options.map((view) => {
        const Icon = VIEW_ICONS[view]
        const isActive = value === view

        return (
          <Link
            key={view}
            href={hrefFor(view)}
            role="button"
            replace
            scroll={false}
            aria-pressed={isActive}
            aria-label={VIEW_LABELS[view]}
            title={VIEW_LABELS[view]}
            className={cn(
              'flex size-7 items-center justify-center rounded-md transition-colors',
              isActive
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Icon className="size-4" />
          </Link>
        )
      })}
    </div>
  )
}

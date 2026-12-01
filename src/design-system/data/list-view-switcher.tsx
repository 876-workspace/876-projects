'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'

import { cn } from '@/lib/utils'
import { LayoutGrid, ListBullet, TableIcon } from '@/components/ui/icons'
import { ALL_LIST_VIEWS, type ListView } from '@/components/ui/lib/list-view'

// Type-only re-export — erased at compile time, so it does not trip the
// client-reference restriction that applies to `resolveListView` (a value).
export type { ListView } from '@/components/ui/lib/list-view'

const VIEW_ICONS: Record<ListView, typeof TableIcon> = {
  table: TableIcon,
  list: ListBullet,
  cards: LayoutGrid,
}

const VIEW_LABELS: Record<ListView, string> = {
  table: 'Table view',
  list: 'List view',
  cards: 'Cards view',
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
 * Table / List / Cards switcher for a Console list page, drawn as a segmented
 * control. Hidden on phones, where lists show their row design. Plain string props only — no function props — because a server
 * component resolves `value` from `searchParams` (via `resolveListView` in
 * `@876/ui/lib/list-view`) and passes it straight in; this component owns the
 * URL write itself, the same shape as other URL-backed list controls.
 *
 * Navigates with `<Link>`, not an imperative `router.replace()` call: an
 * imperative `router.replace` from a plain button click does not reliably
 * invalidate Next's client Router Cache for a query-only change, which made
 * the pressed view never actually swap the rendered list even though the URL
 * updated.
 *
 * Import `ListView`/`resolveListView` from `@876/ui/lib/list-view`, not from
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
      data-console-ds
      role="group"
      aria-label="List view"
      className={cn('ds-segmented shrink-0 max-md:hidden', className)}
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
            className="ds-segment focus-visible:ring-data/40 w-8 px-0 outline-none focus-visible:ring-2"
          >
            <Icon className="size-4" />
          </Link>
        )
      })}
    </div>
  )
}

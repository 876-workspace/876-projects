'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { toast } from 'sonner'

import { cn } from '@/lib/utils'
import { LayoutGrid, ListBullet, TableIcon } from '@/components/ui/icons'
import {
  ALL_LIST_VIEWS,
  resolveListView,
  type ListView,
} from '@/components/ui/lib/list-view'
import { useViewPreferences } from '@/lib/personalization/react'
import {
  viewPreferenceSchema,
  type ViewPreference,
} from '@/lib/personalization/views'
import { updateViewPreference } from '@/lib/client/view-preferences'

// Type-only re-export — erased at compile time, so it does not trip the
// client-reference restriction that applies to `resolveListView` (a value).
export type { ListView } from '@/components/ui/lib/list-view'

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
  /** Current view, resolved server-side from `?view=` or stored preference. */
  value: ListView
  /** Which views this list actually supports, in display order. */
  options?: readonly ListView[]
  /** URL query param name when URL-backed. Defaults to `'view'`. */
  paramKey?: string
  /**
   * Controlled callback mode: renders segmented buttons instead of URL links,
   * for lists backed by view preferences without adding URL query parameters.
   */
  onValueChange?: (view: ListView) => void
  /** Disables switching while a preference write is pending. */
  disabled?: boolean
  className?: string
}

function UrlListViewSwitcher({
  value,
  options,
  paramKey,
  className,
}: {
  value: ListView
  options: readonly ListView[]
  paramKey: string
  className?: string
}) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const defaultOption = options[0] ?? 'table'

  function hrefFor(view: ListView): string {
    const params = new URLSearchParams(searchParams.toString())
    if (view === defaultOption) params.delete(paramKey)
    else params.set(paramKey, view)

    const next = params.toString()
    return next ? `${pathname}?${next}` : pathname
  }

  return (
    <div
      data-console-ds
      data-slot="list-view-switcher"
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

/**
 * Table / List / Cards / Grid switcher for a Console list page, drawn as a
 * segmented control. Hidden on phones, where lists show their row design.
 *
 * Without `onValueChange`, navigates with `<Link>` to write `?view=`. With
 * `onValueChange`, switches via buttons so lists that persist layout in view
 * preferences do not add query parameters or read `useSearchParams`.
 */
export function ListViewSwitcher({
  value,
  options = ALL_LIST_VIEWS,
  paramKey = 'view',
  onValueChange,
  disabled = false,
  className,
}: ListViewSwitcherProps) {
  if (!onValueChange) {
    return (
      <UrlListViewSwitcher
        value={value}
        options={options}
        paramKey={paramKey}
        className={className}
      />
    )
  }

  return (
    <div
      data-console-ds
      data-slot="list-view-switcher"
      role="group"
      aria-label="List view"
      className={cn('ds-segmented shrink-0 max-md:hidden', className)}
    >
      {options.map((view) => {
        const Icon = VIEW_ICONS[view]
        const isActive = value === view
        return (
          <button
            key={view}
            type="button"
            disabled={disabled}
            aria-pressed={isActive}
            aria-label={VIEW_LABELS[view]}
            title={VIEW_LABELS[view]}
            onClick={() => {
              if (!isActive) onValueChange(view)
            }}
            className="ds-segment focus-visible:ring-data/40 w-8 cursor-pointer px-0 outline-none focus-visible:ring-2 disabled:opacity-50"
          >
            <Icon className="size-4" />
          </button>
        )
      })}
    </div>
  )
}

const DEFAULT_STORED_OPTIONS: readonly ListView[] = ['list', 'grid']

/** Extracts a supported `ListView` from a stored `ViewPreference`. */
export function listViewFromPreference(
  preference: ViewPreference | undefined,
  options: readonly ListView[],
  defaultView: ListView = options[0] ?? 'list'
): ListView {
  const ref = preference?.defaultViewRef
  if (!ref?.startsWith('system:')) return defaultView
  const candidate = ref.slice('system:'.length)
  return (options as readonly string[]).includes(candidate)
    ? resolveListView(candidate, options)
    : defaultView
}

type ListViewPreferenceContextValue = {
  resource: string
  options: readonly ListView[]
  view: ListView
  pending: boolean
  setView: (next: ListView) => void
}

const ListViewPreferenceContext =
  React.createContext<ListViewPreferenceContextValue | null>(null)

const STORAGE_PREFIX = 'projects:view-preference:'
const storedViewListeners = new Set<() => void>()

function notifyStoredViewListeners() {
  for (const listener of storedViewListeners) listener()
}

function subscribeStoredView(onStoreChange: () => void) {
  storedViewListeners.add(onStoreChange)
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStoreChange)
  }
  return () => {
    storedViewListeners.delete(onStoreChange)
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStoreChange)
    }
  }
}

function readRawStoredPreference(resource: string | undefined): string | null {
  if (!resource || typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(`${STORAGE_PREFIX}${resource}`)
  } catch {
    return null
  }
}

function parseStoredPreference(raw: string | null): ViewPreference | undefined {
  if (!raw) return undefined
  try {
    const parsed = viewPreferenceSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

function usePersistedListViewState(
  resource: string | undefined,
  options: readonly ListView[],
  defaultView: ListView,
  initialPreference?: ViewPreference
): [ListView, (next: ListView) => void, boolean] {
  const optionsKey = options.join(',')
  const stableOptions = React.useMemo(
    () =>
      optionsKey ? (optionsKey.split(',') as ListView[]) : DEFAULT_STORED_OPTIONS,
    [optionsKey]
  )

  const [optimisticView, setOptimisticView] = React.useState<ListView | null>(
    null
  )

  const rawStored = React.useSyncExternalStore(
    subscribeStoredView,
    () => readRawStoredPreference(resource),
    () => null
  )

  const storedPreference = React.useMemo(
    () => parseStoredPreference(rawStored),
    [rawStored]
  )

  const onError = React.useCallback(
    () => toast.error('Could not save view preference'),
    []
  )

  const { preference, pending, update } = useViewPreferences({
    resource,
    initial: initialPreference,
    save: updateViewPreference,
    onError,
    onSaved: notifyStoredViewListeners,
    onExternalChange: notifyStoredViewListeners,
  })

  const effectivePreference =
    storedPreference ??
    (preference.defaultViewRef !== null ? preference : initialPreference)

  const view =
    (pending ? optimisticView : null) ??
    (effectivePreference
      ? listViewFromPreference(effectivePreference, stableOptions, defaultView)
      : defaultView)

  const setView = React.useCallback(
    (next: ListView) => {
      if (!(stableOptions as readonly string[]).includes(next)) return
      setOptimisticView(next)
      void update(
        next === defaultView ? 'clear-default' : 'set-default',
        next === defaultView ? undefined : `system:${next}`
      )
    },
    [stableOptions, defaultView, update]
  )

  return [view, setView, pending]
}

/**
 * Stored list-view preference backed by Console's `useViewPreferences`.
 * Starts at `defaultView` on SSR and hydrates from storage after mount so
 * server and client markup stay aligned without adding URL query parameters.
 */
export function useStoredListView(
  resource: string,
  options: readonly ListView[] = DEFAULT_STORED_OPTIONS,
  defaultView: ListView = options[0] ?? 'list',
  initialPreference?: ViewPreference
): [ListView, (next: ListView) => void, boolean] {
  const context = React.useContext(ListViewPreferenceContext)
  const useContextState = context?.resource === resource

  const [localView, setLocalView, pending] = usePersistedListViewState(
    useContextState ? undefined : resource,
    options,
    defaultView,
    initialPreference
  )

  if (useContextState) {
    return [context.view, context.setView, context.pending]
  }
  return [localView, setLocalView, pending]
}

/**
 * Shares a single stored list-view state between a page's `ResourceToolbar`
 * (`ListViewSwitcher`) and its streamed `<Suspense>` body without adding URL
 * query parameters.
 */
export function ListViewPreferenceProvider({
  resource,
  options = DEFAULT_STORED_OPTIONS,
  defaultView = options[0] ?? 'list',
  initialPreference,
  children,
}: {
  resource: string
  options?: readonly ListView[]
  defaultView?: ListView
  initialPreference?: ViewPreference
  children: React.ReactNode
}) {
  const optionsKey = options.join(',')
  const stableOptions = React.useMemo(
    () => (optionsKey ? (optionsKey.split(',') as ListView[]) : DEFAULT_STORED_OPTIONS),
    [optionsKey]
  )
  const [view, setView, pending] = usePersistedListViewState(
    resource,
    stableOptions,
    defaultView,
    initialPreference
  )

  const value = React.useMemo(
    () => ({ resource, options: stableOptions, view, pending, setView }),
    [resource, stableOptions, view, pending, setView]
  )

  return (
    <ListViewPreferenceContext.Provider value={value}>
      {children}
    </ListViewPreferenceContext.Provider>
  )
}

/** Optional reader for children that only render inside a `ListViewPreferenceProvider`. */
export function useListViewPreferenceContext() {
  return React.useContext(ListViewPreferenceContext)
}

'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { CheckIcon, ChevronDown, PinIcon, SearchIcon, Star } from '@/components/ui/icons'
import { MAX_PINNED_VIEWS } from '@876/projects/preferences'
import type { ViewPreference } from '@/lib/personalization/views'
import { buildFilterHref } from '@/components/patterns/filter-href'
import { cn } from '@/lib/utils'
import { useViewPreference } from './use-view-preference'
import { PageTitle } from '@/design-system/layout/page'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'

/** A URL-backed selector for the current named view. */
export type ViewHeadingOption = {
  value: string
  label: string
  count?: number
  disabled?: boolean
  /** Explicit URL for a view (e.g. saved views or cross-param links). */
  href?: string
  /** Preference identity, independent of the route and display label. */
  viewRef?: `system:${string}` | `saved:${string}`
}

/** A group of named views with a section heading. */
export type ViewHeadingSection = {
  label: string
  views: readonly ViewHeadingOption[]
}

export type ViewHeadingProps = {
  /** Place the selector in the page title on every screen size. */
  titleDropdown?: boolean
  /** The fallback resource name, e.g. "Users", "Organizations", "Requests". */
  label: string
  /** The currently active view value (defaults to reading from URL searchParams). */
  value?: string
  /** Flat list of views. Mutually exclusive with `sections`. */
  views?: readonly ViewHeadingOption[]
  /** Alias for `views`. */
  options?: readonly ViewHeadingOption[]
  /** Grouped sections of views (e.g. Standard Views, Saved Views). */
  sections?: readonly ViewHeadingSection[]
  /** The URL query parameter key (defaults to 'status'). */
  paramKey?: string
  /** The base path for generated links (defaults to current pathname). */
  basePath?: string
  /** Overrides the default view. Status views default to active when available; others default to all. */
  defaultValue?: string
  /** Section label when using a flat list of views (defaults to 'Standard views'). */
  sectionLabel?: string
  /** Whether to show a search filter input inside the dropdown menu (defaults to true if > 6 views). */
  searchable?: boolean
  resource?: 'users' | 'organizations' | (string & {})
  initialPreference?: ViewPreference
  /** Offer persistent pins using the existing selector; does not change list rows. */
  enablePins?: boolean
}

export function ViewHeading({
  titleDropdown = false,
  label,
  value,
  views,
  options,
  sections,
  paramKey = 'status',
  basePath,
  defaultValue,
  sectionLabel = 'Standard views',
  searchable,
  resource,
  initialPreference,
  enablePins = false,
}: ViewHeadingProps) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [searchQuery, setSearchQuery] = useState('')
  const { preference, pending, update } = useViewPreference(
    resource,
    initialPreference
  )

  const normalizedSections: readonly ViewHeadingSection[] = sections ?? [
    {
      label: sectionLabel,
      views: views ?? options ?? [],
    },
  ]

  const allViews = normalizedSections.flatMap((section) => section.views)
  const defaultView =
    defaultValue ??
    (paramKey === 'status' &&
    allViews.some((option) => option.value === 'active')
      ? 'active'
      : 'all')

  const heading = <PageTitle>{label}</PageTitle>
  if (allViews.length < 2) return heading

  const preferred = allViews.find(
    (option) => !option.disabled && viewRef(option) === preference.defaultViewRef
  )?.value
  const candidate =
    value ?? searchParams.get(paramKey) ?? preferred ?? defaultView
  const selected =
    allViews.find((option) => option.value === candidate) ??
    allViews.find((option) => option.value === defaultView)

  function hrefFor(option: ViewHeadingOption) {
    if (option.href) return option.href
    return buildFilterHref(
      basePath ?? pathname,
      searchParams,
      paramKey,
      option.value,
      resource ? undefined : defaultView
    )
  }

  const shouldShowSearch = searchable ?? allViews.length >= 8

  const favoriteViews = resource
    ? allViews.filter((view) =>
        preference.favoriteViewRefs.includes(viewRef(view))
      )
    : []
  const displaySections = favoriteViews.length
    ? [
        { label: 'Favorites', views: favoriteViews },
        ...normalizedSections.map((section) => ({
          ...section,
          views: section.views.filter(
            (view) =>
              !preference.favoriteViewRefs.includes(viewRef(view))
          ),
        })),
      ]
    : normalizedSections
  const pinnedRefs = preference.pinnedViewRefs ?? []
  const pinned = enablePins
    ? pinnedRefs.flatMap((ref) => {
        const option = allViews.find((view) => !view.disabled && viewRef(view) === ref)
        return option ? [option] : []
      })
    : []
  const menuSections = pinned.length
    ? [
        { label: 'Pinned views', views: pinned },
        ...displaySections.map((section) => ({
          ...section,
          views: section.views.filter((view) => !pinnedRefs.includes(viewRef(view))),
        })),
      ]
    : displaySections
  const filteredSections = menuSections
    .map((section) => ({
      ...section,
      views: section.views.filter((view) =>
        view.label.toLowerCase().includes(searchQuery.trim().toLowerCase())
      ),
    }))
    .filter((section) => section.views.length > 0)

  const currentView = selected ? viewLabel(selected, label) : label
  const title =
    !selected || selected.label === label
      ? label
      : currentView !== selected.label
        ? selected.label
        : `${label}: ${selected.label}`

  const trigger = (
    <DropdownMenuTrigger
      aria-label={`Change ${label.toLowerCase()} view`}
      className={cn(
        'group inline-flex items-center gap-1.5 outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
        titleDropdown
          ? 'text-title text-fg hover:bg-hover min-h-11 max-w-full appearance-none rounded-md text-left md:min-h-9'
          : 'bg-filled hover:bg-filled-hover text-small text-fg rounded-pill h-(--console-control-sm) shrink-0 px-3 font-medium whitespace-nowrap transition-colors max-md:hidden'
      )}
    >
      <span className="truncate">{titleDropdown ? title : currentView}</span>
      <ChevronDown
        aria-hidden="true"
        className="text-fg-muted size-3.5 shrink-0 transition-transform duration-200 group-data-[popup-open]:rotate-180"
      />
    </DropdownMenuTrigger>
  )
  const chipViews = displaySections.flatMap((section) => section.views)

  return (
    <div
      data-slot="view-heading"
      className={cn(
        'min-w-0',
        !titleDropdown &&
          'flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-x-3 md:gap-y-2'
      )}
    >
      {titleDropdown ? null : (
        <>
          {heading}
          <nav aria-label={`${label} views`} className="ds-chip-row md:hidden">
            {chipViews.map((option) =>
              option.disabled ? null : (
                <Link
                  key={option.value}
                  href={hrefFor(option)}
                  aria-current={
                    selected?.value === option.value ? 'true' : undefined
                  }
                  className="ds-chip gap-1.5 outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
                >
                  {viewLabel(option, label)}
                  {option.count !== undefined ? (
                    <span className="tabular-nums opacity-70">
                      {option.count}
                    </span>
                  ) : null}
                </Link>
              )
            )}
          </nav>
        </>
      )}
      <DropdownMenu>
        {titleDropdown ? (
          <PageTitle aria-label={title}>{trigger}</PageTitle>
        ) : (
          trigger
        )}
        <DropdownMenuContent
          align="start"
          className="w-[min(280px,calc(100vw-32px))] max-w-80 rounded-xl p-1.5 sm:w-68 sm:p-2"
        >
          {shouldShowSearch ? (
            <div className="p-1 pb-1.5">
              <div className="relative flex items-center">
                <SearchIcon
                  aria-hidden="true"
                  className="text-fg-muted pointer-events-none absolute left-2.5 size-3.5"
                />
                <input
                  type="text"
                  placeholder="Search views..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  className="bg-filled text-fg placeholder:text-fg-muted w-full rounded-lg py-1.5 pr-2.5 pl-8 text-xs outline-none focus:ring-1 focus:ring-(--console-focus)"
                />
              </div>
            </div>
          ) : null}

          {filteredSections.length === 0 ? (
            <div className="text-caption text-fg-muted py-2 text-center">
              No views found
            </div>
          ) : (
            filteredSections.map((section, idx) => (
              <div key={section.label}>
                {idx > 0 ? <DropdownMenuSeparator className="my-1" /> : null}
                <DropdownMenuLabel className="text-fg-muted px-2 pt-1 pb-1 text-[0.6875rem] font-semibold tracking-wider uppercase">
                  {section.label}
                </DropdownMenuLabel>
                {section.views.map((option) => {
                  const active = selected?.value === option.value
                  const ref = viewRef(option)
                  const favorite = preference.favoriteViewRefs.includes(ref)
                  const isDefault = preference.defaultViewRef === ref
                  const favoriteLabel = favorite
                    ? `Remove ${option.label} from favorites`
                    : `Add ${option.label} to favorites`
                  const defaultLabel = isDefault
                    ? `“${option.label}” is my default`
                    : `Make “${option.label}” my default`
                  return (
                    <div key={option.value} className="flex items-center">
                      <DropdownMenuItem
                        key={option.value}
                        className={cn(
                          'text-body h-11 min-w-0 flex-1 cursor-pointer rounded-lg px-2 transition-colors sm:h-9',
                          active
                            ? 'text-fg bg-accent-soft focus:bg-accent-soft font-medium'
                            : 'text-fg focus:bg-hover font-normal'
                        )}
                        disabled={option.disabled}
                        render={
                          option.disabled ? undefined : (
                            <Link
                              href={hrefFor(option)}
                              aria-current={active ? 'true' : undefined}
                            />
                          )
                        }
                      >
                        <span className="text-accent-fg flex size-4 shrink-0 items-center justify-center">
                          {active ? (
                            <CheckIcon
                              aria-hidden="true"
                              className="text-accent-fg size-4"
                            />
                          ) : null}
                        </span>
                        <span className="truncate">{option.label}</span>
                        {resource && isDefault ? (
                          <span className="text-fg-muted text-caption ml-auto">
                            Default
                          </span>
                        ) : null}
                        {option.count !== undefined && (
                          <span className="text-fg-muted text-caption ml-auto pl-2 tabular-nums">
                            {option.count}
                          </span>
                        )}
                      </DropdownMenuItem>
                      {resource && !option.disabled ? (
                        <>
                          <DropdownMenuItem
                            aria-label={favoriteLabel}
                            title={favoriteLabel}
                            disabled={pending}
                            closeOnClick={false}
                            nativeButton
                            render={<button type="button" />}
                            onClick={() => void update(favorite ? 'unfavorite' : 'favorite', ref)}
                            className="text-fg-muted flex size-11 shrink-0 items-center justify-center rounded-lg px-0 sm:size-9"
                          >
                            <Star aria-hidden="true" className={cn('size-4', favorite ? '!text-(--console-info-fg)' : 'fill-none stroke-current')} />
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            aria-label={defaultLabel}
                            title={defaultLabel}
                            disabled={pending || isDefault}
                            closeOnClick={false}
                            nativeButton
                            render={<button type="button" />}
                            onClick={() => void update('set-default', ref)}
                            className="text-fg-muted flex size-11 shrink-0 items-center justify-center rounded-lg px-0 sm:size-9"
                          >
                            <PinIcon aria-hidden="true" className={cn('size-4', isDefault && 'text-accent-fg')} />
                          </DropdownMenuItem>
                        </>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            ))
          )}
          {enablePins && resource && selected && !selected.disabled ? (
            <>
              <DropdownMenuSeparator className="my-1" />
              <DropdownMenuItem
                disabled={pending || (!pinnedRefs.includes(viewRef(selected)) && pinnedRefs.length >= MAX_PINNED_VIEWS)}
                closeOnClick={false}
                nativeButton
                render={<button type="button" />}
                onClick={() => void update(
                  pinnedRefs.includes(viewRef(selected)) ? 'unpin' : 'pin',
                  viewRef(selected)
                )}
              >
                {pinnedRefs.includes(viewRef(selected)) ? 'Unpin this view' : 'Pin this view'}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function viewRef(option: ViewHeadingOption) {
  return option.viewRef ?? `system:${option.value}`
}

/**
 * A view label with the repeated resource name removed.
 */
export function viewLabel(
  option: ViewHeadingOption,
  pageLabel: string
): string {
  const full = option.label
  const suffix = ` ${pageLabel}`.toLowerCase()
  if (full.toLowerCase().endsWith(suffix) && full.length > suffix.length) {
    return full.slice(0, full.length - suffix.length)
  }
  return full
}

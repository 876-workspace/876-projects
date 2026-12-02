'use client'

import * as React from 'react'
import Link from 'next/link'

import { cn } from '@/lib/utils'
import { ListBullet, SearchIcon, TableIcon } from '@/components/ui/icons'
import type { ViewHeadingSection } from '@/design-system/data/view-heading'

export type SavedViewsRailProps = {
  sections: readonly ViewHeadingSection[]
  activeValue: string
  label?: string
  className?: string
}

/**
 * Compact left saved-views list paired with dense grid views (reference frame
 * f05.png), built on Console card and `.ds-nav-item` tokens. Hidden below `lg`
 * where `ViewHeading` owns view switching.
 */
export function SavedViewsRail({
  sections,
  activeValue,
  label = 'Views',
  className,
}: SavedViewsRailProps) {
  const [query, setQuery] = React.useState('')

  const allCount = sections.reduce(
    (total, section) => total + section.views.length,
    0
  )
  const showSearch = allCount >= 6
  const needle = query.trim().toLowerCase()

  const filteredSections = sections
    .map((section) => ({
      ...section,
      views: section.views.filter(
        (view) =>
          !view.disabled &&
          (!needle || view.label.toLowerCase().includes(needle))
      ),
    }))
    .filter((section) => section.views.length > 0)

  if (allCount === 0) return null

  return (
    <aside
      data-console-ds
      data-slot="saved-views-rail"
      aria-label={label}
      className={cn(
        'bg-panel border-line rounded-card hidden w-56 shrink-0 flex-col overflow-hidden border p-2.5 lg:flex',
        className
      )}
    >
      {showSearch ? (
        <div className="relative mb-2 flex items-center">
          <SearchIcon
            aria-hidden="true"
            className="text-fg-muted pointer-events-none absolute left-2.5 size-3.5"
          />
          <input
            type="text"
            aria-label="Find a view"
            placeholder="Find a view"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="bg-filled text-fg placeholder:text-fg-muted text-caption rounded-control w-full py-1.5 pr-2.5 pl-8 outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)"
          />
        </div>
      ) : null}

      <nav aria-label={label} className="flex flex-col gap-1">
        {filteredSections.length === 0 ? (
          <p className="text-caption text-fg-muted px-2 py-3 text-center">
            No matching views
          </p>
        ) : (
          filteredSections.map((section, sectionIndex) => (
            <div
              key={section.label}
              role="group"
              aria-label={section.label}
              className="flex flex-col gap-0.5"
            >
              <p
                className={cn(
                  'ds-nav-group-label',
                  sectionIndex === 0 && 'pt-1!'
                )}
              >
                {section.label}
              </p>
              {section.views.map((view) => {
                const isActive = view.value === activeValue
                const Icon = sectionIndex === 0 ? TableIcon : ListBullet
                return (
                  <Link
                    key={view.value}
                    href={view.href ?? '#'}
                    aria-current={isActive ? 'page' : undefined}
                    className="ds-nav-item min-w-0 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) aria-[current=page]:font-medium"
                  >
                    <Icon
                      aria-hidden="true"
                      className="size-3.5 shrink-0 opacity-80"
                    />
                    <span className="min-w-0 flex-1 truncate">{view.label}</span>
                    {view.count !== undefined ? (
                      <span className="text-caption shrink-0 tabular-nums opacity-75">
                        {view.count}
                      </span>
                    ) : null}
                  </Link>
                )
              })}
            </div>
          ))
        )}
      </nav>
    </aside>
  )
}

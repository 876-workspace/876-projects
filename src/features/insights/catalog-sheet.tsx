'use client'

import { useState, type ReactNode } from 'react'
import { INSIGHT_CATEGORIES } from '@876/projects/contracts'

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/design-system/overlays/sheet'
import { Button } from '@/design-system/primitives/button'
import { INSIGHT_CATALOG } from './catalog'
import { defaultScope, type ScopeOptions } from './edit'
import { InlineSearchInput } from '@/design-system/forms/inline-search-input'

export type CatalogEntry = {
  key: string
  category: string
  name: string
  description: string
  /** An example of the tile, shown before it is added. */
  preview?: () => ReactNode
  /** Why it cannot be added now. */
  unusable?: string
}

export type CatalogCategory = { key: string; label: string }

/** The insights as catalog entries, each with an example. */
export function insightEntries(options: ScopeOptions): CatalogEntry[] {
  return INSIGHT_CATALOG.map((definition) => ({
    key: definition.key,
    category: definition.category,
    name: definition.name,
    description: definition.description,
    preview: () => (
      <definition.render
        title={definition.name}
        size="standard"
        caption="Example"
        data={definition.sample}
      />
    ),
    unusable: defaultScope(definition, options)
      ? undefined
      : 'There is nothing to scope this insight to yet.',
  }))
}

export function searchCatalog<
  T extends Pick<CatalogEntry, 'name' | 'description'>,
>(entries: readonly T[], query: string): readonly T[] {
  const words = query.trim().toLowerCase()
  if (!words) return entries
  return entries.filter((entry) =>
    `${entry.name} ${entry.description}`.toLowerCase().includes(words)
  )
}

/** What a person can add, by category. */
export function CatalogSheet({
  open,
  title = 'Add insight',
  entries,
  categories = INSIGHT_CATEGORIES,
  full,
  onClose,
  onAdd,
}: {
  open: boolean
  title?: string
  entries: readonly CatalogEntry[]
  categories?: readonly CatalogCategory[]
  /** The dashboard already holds as many tiles as it may. */
  full: boolean
  onClose: () => void
  onAdd: (key: string) => void
}) {
  const [query, setQuery] = useState('')
  const [previewed, setPreviewed] = useState<string | null>(null)
  const found = searchCatalog(entries, query)

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>
            {full
              ? 'This dashboard is full. Remove a tile to add another.'
              : 'Choose a tile to see more, then add it.'}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 overflow-y-auto px-5 pt-1 pb-5">
          <InlineSearchInput
            type="search"
            ariaLabel="Search tiles"
            placeholder="Search"
            value={query}
            onChange={setQuery}
            slashShortcut
          />
          {found.length === 0 ? (
            <p className="text-small text-fg-muted">Nothing matches.</p>
          ) : null}
          {categories.map((category) => {
            const shownEntries = found.filter(
              (entry) => entry.category === category.key
            )
            if (shownEntries.length === 0) return null
            return (
              <section key={category.key} aria-label={category.label}>
                <h3 className="text-caption text-fg-muted font-medium">
                  {category.label}
                </h3>
                <ul className="divide-line divide-y">
                  {shownEntries.map((entry) => {
                    const shown = previewed === entry.key
                    return (
                      <li key={entry.key} className="py-2">
                        <button
                          type="button"
                          aria-expanded={shown}
                          className="focus-visible:outline-info flex min-h-11 w-full flex-col items-start rounded-sm text-left focus-visible:outline-2"
                          onClick={() => setPreviewed(shown ? null : entry.key)}
                        >
                          <span className="text-small text-fg font-medium">
                            {entry.name}
                          </span>
                          <span className="text-caption text-fg-muted">
                            {entry.description}
                          </span>
                        </button>
                        {shown ? (
                          <div className="mt-2 flex flex-col gap-2">
                            {entry.preview ? (
                              <div inert>{entry.preview()}</div>
                            ) : null}
                            {entry.unusable ? (
                              <p className="text-caption text-fg-muted">
                                {entry.unusable}
                              </p>
                            ) : null}
                            <Button
                              size="sm"
                              disabled={full || Boolean(entry.unusable)}
                              onClick={() => onAdd(entry.key)}
                            >
                              Add {entry.name}
                            </Button>
                          </div>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </div>
      </SheetContent>
    </Sheet>
  )
}

'use client'

import { useState } from 'react'
import { INSIGHT_CATEGORIES } from '@876/projects/contracts'

import { Input } from '@/design-system/forms/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/design-system/overlays/sheet'
import { Button } from '@/design-system/primitives/button'
import { INSIGHT_CATALOG, type InsightDefinition } from './catalog'
import { defaultScope, type ScopeOptions } from './edit'

export function searchCatalog(query: string): readonly InsightDefinition[] {
  const words = query.trim().toLowerCase()
  if (!words) return INSIGHT_CATALOG
  return INSIGHT_CATALOG.filter((definition) =>
    `${definition.name} ${definition.description}`
      .toLowerCase()
      .includes(words)
  )
}

/** The insights a person can add, by category, with an example of each. */
export function CatalogSheet({
  open,
  options,
  full,
  onClose,
  onAdd,
}: {
  open: boolean
  options: ScopeOptions
  /** The dashboard already holds as many tiles as it may. */
  full: boolean
  onClose: () => void
  onAdd: (definition: InsightDefinition) => void
}) {
  const [query, setQuery] = useState('')
  const [previewed, setPreviewed] = useState<string | null>(null)
  const found = searchCatalog(query)

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Add insight</SheetTitle>
          <SheetDescription>
            {full
              ? 'This dashboard is full. Remove a tile to add another.'
              : 'Choose an insight to see an example, then add it.'}
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-5 pb-5">
          <Input
            type="search"
            aria-label="Search insights"
            placeholder="Search insights"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {found.length === 0 ? (
            <p className="text-small text-fg-muted">No insight matches.</p>
          ) : null}
          {INSIGHT_CATEGORIES.map((category) => {
            const entries = found.filter(
              (definition) => definition.category === category.key
            )
            if (entries.length === 0) return null
            return (
              <section key={category.key} aria-label={category.label}>
                <h3 className="text-caption text-fg-muted font-medium">
                  {category.label}
                </h3>
                <ul className="divide-line divide-y">
                  {entries.map((definition) => {
                    const shown = previewed === definition.key
                    const usable = defaultScope(definition, options) !== null
                    return (
                      <li key={definition.key} className="py-2">
                        <button
                          type="button"
                          aria-expanded={shown}
                          className="focus-visible:outline-info flex min-h-11 w-full flex-col items-start rounded-sm text-left focus-visible:outline-2"
                          onClick={() =>
                            setPreviewed(shown ? null : definition.key)
                          }
                        >
                          <span className="text-small text-fg font-medium">
                            {definition.name}
                          </span>
                          <span className="text-caption text-fg-muted">
                            {definition.description}
                          </span>
                        </button>
                        {shown ? (
                          <div className="mt-2 flex flex-col gap-2">
                            <div inert>
                              <definition.render
                                title={definition.name}
                                size="standard"
                                caption="Example"
                                data={definition.sample}
                              />
                            </div>
                            {usable ? null : (
                              <p className="text-caption text-fg-muted">
                                There is nothing to scope this insight to yet.
                              </p>
                            )}
                            <Button
                              size="sm"
                              disabled={full || !usable}
                              onClick={() => onAdd(definition)}
                            >
                              Add {definition.name}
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

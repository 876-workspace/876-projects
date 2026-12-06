'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import type { AiCatalogSearchCapability } from '@876/projects/contracts'
import { SearchIcon, XIcon } from '@/components/ui/icons'
import { CAPABILITY_CHIPS } from '@/ai/catalog/format'
import { cn } from '@/lib/utils'

export function CatalogSearchBar({
  initialQuery,
  initialCapabilities,
}: {
  initialQuery: string
  initialCapabilities: readonly AiCatalogSearchCapability[]
}) {
  const router = useRouter()
  const [draft, setDraft] = React.useState<{ base: string; value: string }>({
    base: initialQuery,
    value: initialQuery,
  })
  const query = draft.base === initialQuery ? draft.value : initialQuery
  const setQuery = (value: string) => setDraft({ base: initialQuery, value })

  const buildHref = React.useCallback(
    (nextQuery: string, nextCaps: readonly AiCatalogSearchCapability[]) => {
      const params = new URLSearchParams()
      if (nextQuery.trim()) params.set('q', nextQuery.trim())
      for (const cap of nextCaps) params.append('capability', cap)
      const qs = params.toString()
      return qs ? `/runs/ai-catalog?${qs}` : '/runs/ai-catalog'
    },
    []
  )

  const submitQuery = (event: React.FormEvent) => {
    event.preventDefault()
    router.push(buildHref(query, initialCapabilities))
  }

  const toggleCapability = (cap: AiCatalogSearchCapability) => {
    const next = initialCapabilities.includes(cap)
      ? initialCapabilities.filter((item) => item !== cap)
      : [...initialCapabilities, cap]
    router.push(buildHref(query, next))
  }

  const clearAll = () => {
    setQuery('')
    router.push('/runs/ai-catalog')
  }

  const hasFilters =
    initialQuery.trim().length > 0 || initialCapabilities.length > 0

  return (
    <div className="flex flex-col gap-3">
      <form
        onSubmit={submitQuery}
        role="search"
        aria-label="Search AI catalogue"
        className="flex flex-wrap items-center gap-2"
      >
        <div className="border-line-strong bg-raised focus-within:border-fg-faint h-control rounded-control flex min-w-0 flex-1 items-center gap-2 border px-3">
          <SearchIcon
            aria-hidden="true"
            className="text-fg-muted size-4 shrink-0"
          />
          <input
            type="search"
            name="q"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search models, families, developers, or efforts"
            aria-label="Search models"
            className="text-body text-fg placeholder:text-fg-faint h-full w-full min-w-0 bg-transparent outline-hidden"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('')
                router.push(buildHref('', initialCapabilities))
              }}
              className="text-fg-muted hover:text-fg shrink-0"
            >
              <XIcon aria-hidden="true" className="size-3.5" />
            </button>
          ) : null}
        </div>
        <button
          type="submit"
          className="border-line-strong bg-raised hover:bg-hover text-fg h-control rounded-control shrink-0 border px-3 text-sm font-medium"
        >
          Search
        </button>
      </form>

      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Capability filters"
      >
        {CAPABILITY_CHIPS.map((chip) => {
          const active = initialCapabilities.includes(chip.key)
          return (
            <button
              key={chip.key}
              type="button"
              aria-pressed={active}
              onClick={() => toggleCapability(chip.key)}
              className={cn(
                'rounded-pill border px-2.5 py-1 text-xs transition-colors',
                active
                  ? 'border-info bg-info-soft text-fg font-medium'
                  : 'border-line text-fg-muted hover:text-fg hover:bg-hover'
              )}
            >
              {chip.label}
            </button>
          )
        })}
        {hasFilters ? (
          <button
            type="button"
            onClick={clearAll}
            className="text-fg-muted hover:text-fg ml-1 text-xs underline underline-offset-4"
          >
            Clear filters
          </button>
        ) : null}
      </div>
    </div>
  )
}

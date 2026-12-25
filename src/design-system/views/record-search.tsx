'use client'

import * as React from 'react'

import type { RelationOptionsPage } from '@/components/ui/views/use-resource-view'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/design-system/overlays/command'

const SEARCH_DEBOUNCE_MS = 250

type Option = RelationOptionsPage['options'][number]

/** A search for records, which the server answers one page at a time. */
export function RecordSearch({
  label,
  load,
  isChosen,
  onChoose,
  mark,
}: {
  label: string
  load: (search: {
    q?: string
    cursor?: string
  }) => Promise<RelationOptionsPage | null>
  isChosen: (value: string) => boolean
  onChoose: (option: Option) => void
  /** The record's mark, shown before its name. */
  mark?: (option: Option) => React.ReactNode
}) {
  const [query, setQuery] = React.useState('')
  const [page, setPage] = React.useState<RelationOptionsPage | null>(null)
  const [loading, setLoading] = React.useState(true)
  const loadPage = React.useEffectEvent(load)

  React.useEffect(() => {
    let active = true
    const timer = setTimeout(
      () => {
        setLoading(true)
        void loadPage(query ? { q: query } : {}).then((next) => {
          if (!active) return
          setPage(next)
          setLoading(false)
        })
      },
      query ? SEARCH_DEBOUNCE_MS : 0
    )
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [query])

  async function loadMore() {
    if (!page?.nextCursor) return
    setLoading(true)
    const next = await load({
      ...(query ? { q: query } : {}),
      cursor: page.nextCursor,
    })
    setLoading(false)
    if (next)
      setPage({
        options: [...page.options, ...next.options],
        nextCursor: next.nextCursor,
      })
  }

  return (
    <Command shouldFilter={false} className="p-0">
      <CommandInput
        value={query}
        onValueChange={setQuery}
        placeholder="Search…"
        aria-label={`Search ${label.toLowerCase()}`}
      />
      <CommandList>
        <CommandEmpty>
          {loading
            ? 'Searching…'
            : page
              ? 'No matches found.'
              : 'Could not search. Try again.'}
        </CommandEmpty>
        <CommandGroup>
          {(page?.options ?? []).map((option) => (
            <CommandItem
              key={option.value}
              value={option.value}
              data-checked={isChosen(option.value)}
              onSelect={() => onChoose(option)}
            >
              {mark?.(option)}
              {option.label}
            </CommandItem>
          ))}
          {page?.nextCursor ? (
            <CommandItem value="__more__" onSelect={() => void loadMore()}>
              Show more
            </CommandItem>
          ) : null}
        </CommandGroup>
      </CommandList>
    </Command>
  )
}

'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import Link from 'next/link'

/**
 * A plain-data search entry. Built on the server from the visible hub items
 * plus catalog metadata, so the client component never needs functions and
 * the list stays serializable across the RSC boundary.
 */
export type SettingsSearchEntry = {
  label: string
  href: string
  section: string
  keywords: readonly string[]
}

function matchesEntry(entry: SettingsSearchEntry, query: string): boolean {
  const haystacks = [entry.label, entry.section, ...entry.keywords]
  return haystacks.some((haystack) => haystack.toLowerCase().includes(query))
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

/**
 * Filters `entries` as the viewer types. An empty query renders only the
 * input so the hub underneath stays the primary surface.
 */
export function SettingsSearch({
  entries,
}: {
  entries: readonly SettingsSearchEntry[]
}): ReactElement {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const firstResultRef = useRef<HTMLAnchorElement>(null)
  const listId = useId()

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key !== '/' || event.defaultPrevented) return
      if (isEditableTarget(event.target)) return
      event.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const normalized = query.trim().toLowerCase()
  const results =
    normalized.length === 0
      ? []
      : entries.filter((entry) => matchesEntry(entry, normalized))

  return (
    <div className="mb-6">
      <input
        ref={inputRef}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && results.length > 0) {
            event.preventDefault()
            firstResultRef.current?.click()
          } else if (event.key === 'Escape') {
            setQuery('')
          }
        }}
        placeholder="Search settings"
        aria-label="Search settings"
        aria-controls={results.length > 0 ? listId : undefined}
        className="876-input w-full max-w-md"
      />
      {normalized.length > 0 &&
        (results.length > 0 ? (
          <ul id={listId} className="ds-card mt-2 max-w-md overflow-hidden">
            {results.map((entry, index) => (
              <li key={`${entry.href}-${index}`}>
                <Link
                  ref={index === 0 ? firstResultRef : undefined}
                  href={entry.href}
                  className="group hover:bg-muted/40 flex items-center gap-3 px-4 py-2.5 transition-colors"
                >
                  <span className="text-foreground text-[0.8125rem] font-medium">
                    {entry.label}
                  </span>
                  <span className="text-muted-foreground ml-auto text-[0.75rem]">
                    {entry.section}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground mt-2 text-[0.8125rem]">
            No settings found
          </p>
        ))}
    </div>
  )
}

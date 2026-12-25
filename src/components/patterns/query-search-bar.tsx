'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

import { InlineSearchInput } from '@/design-system/forms/inline-search-input'

const SEARCH_DEBOUNCE_MS = 300

/**
 * One search field that filters as you type: the query goes into `?q=` on
 * `basePath` after a short pause (or at once on Enter), and pagination
 * cursors are dropped, along with any `resetParams` (such as a page number).
 * No separate Search button.
 */
export function QuerySearchBar({
  basePath,
  placeholder,
  className,
  resetParams = [],
  clearOnEscape = false,
}: {
  basePath: string
  placeholder: string
  className?: string
  resetParams?: readonly string[]
  /** Escape empties the field, applies that at once and leaves the field. */
  clearOnEscape?: boolean
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const committedQuery = searchParams.get('q') ?? ''
  const [draft, setDraft] = useState({
    basePath,
    committedQuery,
    query: committedQuery,
    submittedQuery: null as string | null,
    historyRevision: 0,
  })
  if (draft.basePath !== basePath || draft.committedQuery !== committedQuery) {
    const isOwnUpdate =
      draft.basePath === basePath && draft.submittedQuery === committedQuery
    setDraft({
      basePath,
      committedQuery,
      query: isOwnUpdate ? draft.query : committedQuery,
      submittedQuery: null,
      historyRevision: draft.historyRevision + (isOwnUpdate ? 0 : 1),
    })
  }
  const { query, historyRevision } = draft
  const latestSearch = useRef(searchParams)

  useEffect(() => {
    latestSearch.current = searchParams
  }, [searchParams])
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  function applyQuery(nextQuery: string) {
    const params = new URLSearchParams(latestSearch.current)
    params.delete('starting_after')
    params.delete('ending_before')
    for (const param of resetParams) params.delete(param)
    const normalizedQuery = nextQuery.trim()
    if (normalizedQuery) params.set('q', normalizedQuery)
    else params.delete('q')
    setDraft((current) => ({
      ...current,
      submittedQuery:
        normalizedQuery === current.committedQuery ? null : normalizedQuery,
    }))
    const next = params.toString()
    router.replace(next ? `${basePath}?${next}` : basePath)
  }

  function handleChange(nextQuery: string) {
    setDraft((current) => ({ ...current, query: nextQuery }))
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null
      applyQuery(nextQuery)
    }, SEARCH_DEBOUNCE_MS)
  }

  function handleEnter() {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = null
    applyQuery(query)
  }

  function handleEscape() {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = null
    setDraft((current) => ({ ...current, query: '' }))
    applyQuery('')
  }

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
  }, [historyRevision])

  return (
    <InlineSearchInput
      value={query}
      onChange={handleChange}
      onEnter={handleEnter}
      onEscape={clearOnEscape ? handleEscape : undefined}
      placeholder={placeholder}
      className={className}
    />
  )
}

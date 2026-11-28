'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

import { InlineSearchInput } from '@/components/ui/components/inline-search-input'

const SEARCH_DEBOUNCE_MS = 300

/**
 * One search field that filters as you type (Console P4): the query goes into
 * `?q=` on `basePath` (or the current pathname) after a short pause (or at
 * once on Enter), and pagination cursors are dropped. No separate Search button.
 */
export function QuerySearchBar({
  basePath,
  placeholder,
  param,
  paramKey = 'q',
  ariaLabel,
  className,
}: {
  basePath?: string
  placeholder: string
  /** Query parameter name (alias for `paramKey`). */
  param?: string
  paramKey?: string
  ariaLabel?: string
  className?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const key = param ?? paramKey
  const targetPath = basePath ?? pathname ?? ''
  const [query, setQuery] = useState(searchParams.get(key) ?? '')
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  function applyQuery(nextQuery: string) {
    const params = new URLSearchParams(searchParams.toString())
    params.delete('after')
    params.delete('before')
    params.delete('cursor')
    params.delete('starting_after')
    params.delete('startingAfter')
    if (nextQuery.trim()) params.set(key, nextQuery.trim())
    else params.delete(key)
    const next = params.toString()
    router.replace(next ? `${targetPath}?${next}` : targetPath)
  }

  function handleChange(nextQuery: string) {
    setQuery(nextQuery)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(
      () => applyQuery(nextQuery),
      SEARCH_DEBOUNCE_MS
    )
  }

  function handleEnter() {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    applyQuery(query)
  }

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [])

  return (
    <InlineSearchInput
      value={query}
      onChange={handleChange}
      onEnter={handleEnter}
      placeholder={placeholder}
      ariaLabel={ariaLabel ?? placeholder}
      className={className}
    />
  )
}

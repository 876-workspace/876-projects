'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { issuesClient } from '@/lib/client'
import type { WorkItemOption } from '@/types/issues'
import { toneForStateCategory } from '@/features/projects/status-tones'
import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'
import { Skeleton } from '@/design-system/data/skeleton'
import { Spinner } from '@/components/ui/components/spinner'

type SearchStatus = 'idle' | 'searching' | 'loading-more' | 'ready' | 'failed'
type SearchState = {
  key: string
  options: WorkItemOption[]
  status: SearchStatus
  hasMore: boolean
  nextCursor: string | null
}

const SEARCH_DEBOUNCE_MS = 200

export function WorkItemCombobox({
  projectId,
  excludedIds,
  onSelect,
  onEscape,
  selectedItem = null,
  onClear,
  label,
  placeholder = 'Search work items…',
  allowAllProjects = true,
  showSearchHint = false,
  autoFocus = false,
}: {
  projectId: string | null
  excludedIds: readonly string[]
  onSelect: (item: WorkItemOption) => void
  onEscape?: () => void
  selectedItem?: WorkItemOption | null
  onClear?: () => void
  label?: string
  placeholder?: string
  allowAllProjects?: boolean
  showSearchHint?: boolean
  autoFocus?: boolean
}) {
  const listId = useId()
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const wasSelectedRef = useRef(selectedItem !== null)
  const [query, setQuery] = useState('')
  const [allProjects, setAllProjects] = useState(false)
  const [retry, setRetry] = useState(0)
  const [pageCursor, setPageCursor] = useState<string | null>(null)
  const [activeIndex, setActiveIndex] = useState(0)
  const [search, setSearch] = useState<SearchState>({
    key: '',
    options: [],
    status: 'idle',
    hasMore: false,
    nextCursor: null,
  })
  const trimmed = query.trim()
  const excludedKey = [...excludedIds].sort().join('|')
  const searchKey = JSON.stringify([
    trimmed,
    projectId,
    allProjects,
    excludedKey,
  ])
  const expanded =
    !selectedItem &&
    (trimmed.length >= 2 || (showSearchHint && trimmed.length < 2))

  useEffect(() => {
    if (!selectedItem && wasSelectedRef.current) inputRef.current?.focus()
    wasSelectedRef.current = selectedItem !== null
  }, [selectedItem])

  useEffect(() => {
    if (trimmed.length < 2) return
    const loadingMore = pageCursor !== null
    const controller = new AbortController()
    const timer = setTimeout(() => {
      setSearch((current) => {
        if (loadingMore && current.key === searchKey)
          return { ...current, status: 'loading-more' }
        return {
          key: searchKey,
          options: [],
          status: 'searching',
          hasMore: false,
          nextCursor: null,
        }
      })
      void issuesClient
        .search(
          {
            q: trimmed,
            ...(projectId && !allProjects ? { projectId } : {}),
            ...(pageCursor ? { startingAfter: pageCursor } : {}),
          },
          controller.signal
        )
        .then((result) => {
          if (controller.signal.aborted) return
          if (result.error || !result.data) {
            setSearch((current) => ({
              key: searchKey,
              options:
                loadingMore && current.key === searchKey ? current.options : [],
              status: 'failed',
              hasMore:
                loadingMore && current.key === searchKey
                  ? current.hasMore
                  : false,
              nextCursor:
                loadingMore && current.key === searchKey
                  ? current.nextCursor
                  : null,
            }))
            return
          }
          const excluded = new Set(excludedKey ? excludedKey.split('|') : [])
          const options = result.data.results
            .filter((item) => !excluded.has(item.id))
            .map((item) => ({
              id: item.id,
              identifier: item.identifier,
              title: item.title,
              stateCategory: item.stateCategory,
              stateName: item.stateName,
              projectKey: item.projectKey,
            }))
          setSearch((current) => {
            const previous =
              loadingMore && current.key === searchKey ? current.options : []
            const unique = new Map(
              previous.map((option) => [option.id, option])
            )
            for (const option of options) unique.set(option.id, option)
            return {
              key: searchKey,
              options: [...unique.values()],
              status: 'ready',
              hasMore: result.data.hasMore,
              nextCursor: result.data.nextCursor,
            }
          })
        })
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [
    trimmed,
    projectId,
    allProjects,
    excludedKey,
    retry,
    pageCursor,
    searchKey,
  ])

  const currentSearch =
    search.key === searchKey
      ? search
      : {
          key: searchKey,
          options: [],
          status: 'idle' as const,
          hasMore: false,
          nextCursor: null,
        }
  const options = currentSearch.options
  const activeOptionIndex = Math.max(
    0,
    Math.min(activeIndex, options.length - 1)
  )

  function choose(item: WorkItemOption) {
    onSelect(item)
    setQuery('')
    setPageCursor(null)
    setActiveIndex(0)
    inputRef.current?.focus()
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (trimmed) setQuery('')
      else onEscape?.()
      setPageCursor(null)
      return
    }
    if (event.key === 'ArrowDown' && options.length) {
      event.preventDefault()
      setActiveIndex(Math.min(activeOptionIndex + 1, options.length - 1))
    } else if (event.key === 'ArrowUp' && options.length) {
      event.preventDefault()
      setActiveIndex(Math.max(0, activeOptionIndex - 1))
    } else if (event.key === 'Home' && options.length) {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End' && options.length) {
      event.preventDefault()
      setActiveIndex(options.length - 1)
    } else if (event.key === 'Enter' && options[activeOptionIndex]) {
      event.preventDefault()
      choose(options[activeOptionIndex]!)
    }
  }

  return (
    <div className="relative min-w-0 flex-1">
      {label ? <label htmlFor={inputId}>{label}</label> : null}
      {selectedItem ? (
        <div className="flex items-center gap-2">
          <p className="border-line bg-raised text-fg min-w-0 flex-1 truncate rounded-[9px] border p-2 text-xs">
            {selectedItem.identifier} · {selectedItem.title}
          </p>
          {onClear ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onClear()
                inputRef.current?.focus()
              }}
            >
              Change
            </Button>
          ) : null}
        </div>
      ) : (
        <Input
          ref={inputRef}
          id={inputId}
          autoFocus={autoFocus}
          role="combobox"
          aria-label={label ? undefined : 'Search work items'}
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={
            expanded && options[activeOptionIndex]
              ? `${listId}-option-${activeOptionIndex}`
              : undefined
          }
          aria-autocomplete="list"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setPageCursor(null)
            setActiveIndex(0)
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          className="min-w-0"
        />
      )}
      {expanded ? (
        <div className="border-line bg-raised shadow-pop absolute top-full right-0 left-0 z-30 mt-1 overflow-hidden rounded-[14px] border">
          <div
            id={listId}
            role="listbox"
            aria-label="Matching work items"
            className="max-h-52 overflow-y-auto p-1"
          >
            {trimmed.length < 2 ? (
              <p className="text-fg-muted px-2 py-2 text-xs">
                Type at least two characters to search.
              </p>
            ) : null}
            {currentSearch.status === 'searching' ? (
              <div
                className="text-fg-muted flex h-9 items-center gap-2 px-2 text-xs"
                aria-live="polite"
              >
                <Skeleton className="size-3 rounded-full" /> Searching…
              </div>
            ) : null}
            {currentSearch.status === 'loading-more' ? (
              <p className="text-fg-muted px-2 py-2 text-xs" aria-live="polite">
                <Spinner aria-label="Loading more" />
              </p>
            ) : null}
            {currentSearch.status === 'failed' ? (
              <div
                className="flex items-center justify-between gap-2 px-2 py-2 text-xs"
                role="status"
              >
                <span className="text-bad">
                  Couldn&apos;t search. Try again.
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setRetry((value) => value + 1)}
                >
                  Retry
                </Button>
              </div>
            ) : null}
            {currentSearch.status === 'ready' && options.length === 0 ? (
              <p className="text-fg-muted px-2 py-2 text-xs">
                No matching work items.
              </p>
            ) : null}
            {options.map((item, index) => (
              <button
                key={item.id}
                id={`${listId}-option-${index}`}
                type="button"
                role="option"
                aria-selected={index === activeOptionIndex}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(item)}
                className={`focus-visible:outline-info flex min-h-9 w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg px-2 text-left text-xs focus-visible:outline-2 focus-visible:outline-offset-1 ${index === activeOptionIndex ? 'bg-filled' : 'hover:bg-fg/[0.04]'}`}
              >
                <span
                  data-tone={toneForStateCategory(item.stateCategory)}
                  aria-hidden="true"
                  className="size-1.5 shrink-0 rounded-full bg-(--tone)"
                />
                <span className="text-fg font-mono">{item.identifier}</span>
                <span className="text-fg min-w-0 flex-1 truncate">
                  {item.title}
                </span>
                {allProjects && item.projectKey ? (
                  <span className="text-fg-muted text-[10.5px]">
                    {item.projectKey}
                  </span>
                ) : null}
              </button>
            ))}
            {currentSearch.status === 'ready' &&
            currentSearch.hasMore &&
            currentSearch.nextCursor ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-start"
                onClick={() => {
                  setSearch((current) => ({
                    ...current,
                    status: 'loading-more',
                  }))
                  setPageCursor(currentSearch.nextCursor)
                }}
              >
                Load more results
              </Button>
            ) : null}
          </div>
          {allowAllProjects ? (
            <label className="border-line text-fg-muted flex items-center gap-2 border-t px-2 py-1.5 text-xs">
              <input
                type="checkbox"
                checked={allProjects}
                onChange={(event) => {
                  setAllProjects(event.target.checked)
                  setPageCursor(null)
                }}
              />
              All projects
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

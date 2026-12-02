'use client'

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'

import { SearchIcon } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/design-system/overlays/dialog'

export type CommandMenuItem = {
  group: string
  title: string
  href?: string
  keywords?: string[]
  /** Registry label such as `G then I`, shown beside the title. */
  shortcut?: string
  onSelect?: () => void
}

export const OPEN_COMMAND_MENU_EVENT = '876:open-command-menu'

/** Opens the single command menu, optionally pre-filtered (e.g. 'status'). */
export function openCommandMenu(query = '') {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<string>(OPEN_COMMAND_MENU_EVENT, { detail: query })
  )
}

const EMPTY_ITEMS: CommandMenuItem[] = []

type CommandItemSource = () => CommandMenuItem[]

const itemSources = new Set<CommandItemSource>()
const sourceListeners = new Set<() => void>()
let sourcesVersion = 0

function notifySources() {
  sourcesVersion += 1
  sourceListeners.forEach((listener) => listener())
}

function subscribeSources(listener: () => void) {
  sourceListeners.add(listener)
  return () => {
    sourceListeners.delete(listener)
  }
}

function getSourcesVersion() {
  return sourcesVersion
}

function getServerSourcesVersion() {
  return 0
}

/**
 * Contributes dynamic items to every mounted command palette while the
 * calling component stays mounted — the existing palette's extension point,
 * not a second command system. Contributions re-read on every render of the
 * calling component, so they can reflect live state such as a selection.
 */
export function useCommandMenuItems(items: CommandMenuItem[]) {
  const ref = useRef(items)
  useEffect(() => {
    const source: CommandItemSource = () => ref.current
    itemSources.add(source)
    notifySources()
    return () => {
      itemSources.delete(source)
      notifySources()
    }
  }, [])
  useEffect(() => {
    ref.current = items
    notifySources()
  }, [items])
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const contentEditable =
    target.isContentEditable === true ||
    target.getAttribute('contenteditable') === 'true' ||
    target.getAttribute('contenteditable') === ''
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    contentEditable
  )
}

function matches(item: CommandMenuItem, query: string): boolean {
  const haystack = [item.group, item.title, ...(item.keywords ?? [])]
    .join(' ')
    .toLowerCase()
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word))
}

/**
 * Projects-owned command palette: sidebar search trigger plus a filterable
 * grouped dialog. ⌘K/Ctrl+K toggles it; arrows and Enter navigate.
 */
export function CommandMenu({
  items,
  onNavigate,
  onSearch,
  placeholder = 'Search',
  className,
}: {
  items: CommandMenuItem[]
  onNavigate: (href: string) => void
  /** Async results for the typed query, such as issues by key or title. */
  onSearch?: (query: string, signal: AbortSignal) => Promise<CommandMenuItem[]>
  placeholder?: string
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const sourcesVersion = useSyncExternalStore(
    subscribeSources,
    getSourcesVersion,
    getServerSourcesVersion
  )

  const allItems = useMemo(() => {
    // The version invalidates this snapshot when a contribution changes.
    void sourcesVersion
    return [...items, ...[...itemSources].flatMap((source) => source())]
  }, [items, sourcesVersion])

  const trimmedQuery = query.trim()
  const [remoteState, setRemoteState] = useState<{
    query: string
    items: CommandMenuItem[]
  }>({ query: '', items: EMPTY_ITEMS })
  useEffect(() => {
    if (!onSearch || !open || trimmedQuery.length < 2) {
      return
    }
    const controller = new AbortController()
    const timer = setTimeout(() => {
      onSearch(trimmedQuery, controller.signal)
        .then((found) => {
          if (!controller.signal.aborted) {
            setRemoteState({ query: trimmedQuery, items: found })
          }
        })
        .catch(() => {
          // Search is advisory; the local commands keep working.
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [onSearch, open, trimmedQuery])

  const remote =
    onSearch &&
    open &&
    trimmedQuery.length >= 2 &&
    remoteState.query === trimmedQuery
      ? remoteState.items
      : EMPTY_ITEMS

  const results = useMemo(
    () => [
      ...(query.trim() === ''
        ? allItems
        : allItems.filter((item) => matches(item, query))),
      ...remote,
    ],
    [allItems, query, remote]
  )
  const groups = useMemo(() => {
    const order: string[] = []
    const byGroup = new Map<string, CommandMenuItem[]>()
    for (const item of results) {
      if (!byGroup.has(item.group)) {
        byGroup.set(item.group, [])
        order.push(item.group)
      }
      byGroup.get(item.group)!.push(item)
    }
    return order.map((group) => ({ group, items: byGroup.get(group)! }))
  }, [results])

  useEffect(() => {
    if (typeof window === 'undefined') return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'k' || (!event.metaKey && !event.ctrlKey))
        return
      if (isEditableTarget(event.target)) {
        // Keep ⌘K working from inside the palette input so it also closes it.
        if (event.target !== inputRef.current) return
      }
      event.preventDefault()
      setOpen((current) => !current)
    }
    function handleOpenEvent(event: Event) {
      setQuery((event as CustomEvent<string>).detail ?? '')
      setActiveIndex(0)
      setOpen(true)
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener(OPEN_COMMAND_MENU_EVENT, handleOpenEvent)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener(OPEN_COMMAND_MENU_EVENT, handleOpenEvent)
    }
  }, [])

  function handleOpenChange(next: boolean) {
    if (next) {
      setQuery('')
      setActiveIndex(0)
    }
    setOpen(next)
  }

  function handleQueryChange(value: string) {
    setQuery(value)
    setActiveIndex(0)
  }

  function handleSelect(item: CommandMenuItem) {
    setOpen(false)
    if (item.onSelect) {
      item.onSelect()
      return
    }
    if (item.href) onNavigate(item.href)
  }

  function onInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((index) => Math.min(index + 1, results.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter') {
      const item = results[activeIndex]
      if (item) handleSelect(item)
    }
  }

  let flatIndex = -1

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'border-line bg-raised text-fg-muted hover:border-line-strong focus-visible:outline-info rounded-control text-caption relative flex h-8 w-full min-w-0 cursor-pointer items-center border pr-10 pl-2.5 shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
          className
        )}
      >
        <SearchIcon aria-hidden="true" className="mr-2 size-3.5 shrink-0" />
        <span className="truncate">{placeholder}</span>
        <kbd className="bg-secondary text-fg-muted pointer-events-none absolute top-1/2 right-1.5 hidden h-5 -translate-y-1/2 items-center gap-0.5 rounded-[6px] px-1.5 font-sans text-[10px] font-medium select-none sm:flex">
          ⌘K
        </kbd>
      </button>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          showCloseButton={false}
          aria-label="Search"
          className="data-closed:zoom-out-100 data-open:zoom-in-100 top-[12%] max-h-[70vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-lg"
        >
          <DialogTitle className="sr-only">Search</DialogTitle>
          <div className="border-line flex items-center gap-2 border-b px-4">
            <SearchIcon
              aria-hidden="true"
              className="text-fg-muted size-4 shrink-0"
            />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => handleQueryChange(event.target.value)}
              onKeyDown={onInputKeyDown}
              placeholder={placeholder}
              role="combobox"
              aria-expanded="true"
              aria-controls="projects-command-results"
              aria-activedescendant={
                results.length ? `projects-command-${activeIndex}` : undefined
              }
              aria-label="Search pages"
              autoFocus
              className="text-fg placeholder:text-fg-muted text-body h-12 w-full bg-transparent outline-none"
            />
          </div>
          <div
            id="projects-command-results"
            role="listbox"
            aria-label="Results"
            className="min-h-0 overflow-y-auto p-2"
          >
            {results.length === 0 ? (
              <p className="text-fg-muted text-small px-3 py-8 text-center">
                No results found.
              </p>
            ) : (
              groups.map(({ group, items: groupItems }) => (
                <div key={group} className="mb-1 last:mb-0">
                  <p className="text-fg-muted text-caption px-3 pt-2 pb-1 font-medium tracking-wide">
                    {group}
                  </p>
                  {groupItems.map((item) => {
                    flatIndex += 1
                    const index = flatIndex
                    const active = index === activeIndex
                    return (
                      <button
                        key={`${item.group}:${item.title}:${index}`}
                        id={`projects-command-${index}`}
                        role="option"
                        aria-selected={active}
                        type="button"
                        onClick={() => handleSelect(item)}
                        onMouseMove={() => {
                          if (!active) setActiveIndex(index)
                        }}
                        className={cn(
                          'text-small flex w-full cursor-pointer items-center rounded-lg px-3 py-2 text-left',
                          active ? 'bg-accent-soft text-accent-fg' : 'text-fg'
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {item.title}
                        </span>
                        {item.shortcut ? (
                          <kbd className="ml-2 shrink-0 text-[10px] opacity-70">
                            {item.shortcut}
                          </kbd>
                        ) : null}
                      </button>
                    )
                  })}
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

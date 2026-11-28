'use client'

import { useCallback, useSyncExternalStore } from 'react'

/** Table row density (D04): 56px rows by default, 42px when compact. */
export type TableDensity = 'comfortable' | 'compact'

const STORAGE_PREFIX = 'projects:table-density:'

const listeners = new Map<string, Set<() => void>>()
const fallbackStore = new Map<string, TableDensity>()

export function parseTableDensity(
  value: string | null | undefined
): TableDensity {
  return value === 'compact' ? 'compact' : 'comfortable'
}

function subscribe(storageKey: string, listener: () => void): () => void {
  let keyListeners = listeners.get(storageKey)
  if (!keyListeners) {
    keyListeners = new Set()
    listeners.set(storageKey, keyListeners)
  }
  keyListeners.add(listener)

  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === storageKey) {
      listener()
    }
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage)
  }

  return () => {
    keyListeners.delete(listener)
    if (keyListeners.size === 0) listeners.delete(storageKey)
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage)
    }
  }
}

function notify(storageKey: string): void {
  listeners.get(storageKey)?.forEach((listener) => listener())
}

function readDensity(storageKey: string, initial: TableDensity): TableDensity {
  if (typeof window === 'undefined') return initial
  try {
    const saved = window.localStorage.getItem(storageKey)
    if (saved !== null) return parseTableDensity(saved)
  } catch {
    // Storage is optional in private browsing.
  }
  return fallbackStore.get(storageKey) ?? initial
}

/**
 * Persisted table density preference for a list view. Defaults to
 * `comfortable` (D04) and switches to `compact` when the reader opts in.
 *
 * Uses `useSyncExternalStore` with a server snapshot of `initial` so server
 * rendering and client hydration match before loading any stored value.
 */
export function useTableDensity(
  key: string,
  initial: TableDensity = 'comfortable'
): [TableDensity, (next: TableDensity) => void] {
  const storageKey = `${STORAGE_PREFIX}${key}`

  const density = useSyncExternalStore(
    useCallback((listener) => subscribe(storageKey, listener), [storageKey]),
    () => readDensity(storageKey, initial),
    () => initial
  )

  const setDensity = useCallback(
    (next: TableDensity) => {
      try {
        window.localStorage.setItem(storageKey, next)
        fallbackStore.delete(storageKey)
      } catch {
        // Storage is optional in private browsing.
        fallbackStore.set(storageKey, next)
      }
      notify(storageKey)
    },
    [storageKey]
  )

  return [density, setDensity]
}

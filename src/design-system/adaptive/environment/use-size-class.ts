'use client'

import { useContext, useSyncExternalStore } from 'react'

import { COMPACT_QUERY, MEDIUM_QUERY, sizeClassForWidth } from './breakpoints'
import { EnvironmentInitialContext } from './environment-context'
import type { SizeClass } from './types'

function subscribeToSize(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {}
  const queries = [COMPACT_QUERY, MEDIUM_QUERY].map((q) => window.matchMedia(q))
  for (const query of queries) query.addEventListener('change', onChange)
  return () => {
    for (const query of queries) query.removeEventListener('change', onChange)
  }
}

function readSizeFromWindow(): SizeClass {
  return sizeClassForWidth(window.innerWidth)
}

/**
 * The current size class. On the server and during hydration it is the
 * provider's hint (`expanded` outside a provider), so server and client
 * markup match; after hydration it follows the real viewport.
 */
export function useSizeClass(): SizeClass {
  const initial = useContext(EnvironmentInitialContext)?.size ?? 'expanded'
  return useSyncExternalStore(
    subscribeToSize,
    readSizeFromWindow,
    () => initial
  )
}

export function useIsCompact(): boolean {
  return useSizeClass() === 'compact'
}

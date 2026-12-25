'use client'

import { useContext, useSyncExternalStore } from 'react'

import { COARSE_POINTER_QUERY, STANDALONE_QUERY } from './breakpoints'
import { EnvironmentInitialContext } from './environment-context'
import type { DisplayMode, InputModality, PerfTier } from './types'
import { PERF_TIERS_ENABLED } from './types'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function subscribeToQueries(queries: string[]) {
  return (onChange: () => void) => {
    if (typeof window.matchMedia !== 'function') return () => {}
    const lists = queries.map((query) => window.matchMedia(query))
    for (const list of lists) list.addEventListener('change', onChange)
    return () => {
      for (const list of lists) list.removeEventListener('change', onChange)
    }
  }
}

function matches(query: string): boolean {
  return (
    typeof window.matchMedia === 'function' && window.matchMedia(query).matches
  )
}

const subscribeInput = subscribeToQueries([COARSE_POINTER_QUERY])
const subscribeDisplay = subscribeToQueries([STANDALONE_QUERY])
const subscribeMotion = subscribeToQueries([REDUCED_MOTION_QUERY])

function subscribePerf(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-perf'],
  })
  return () => observer.disconnect()
}

export function useInputModality(): InputModality {
  const initial = useContext(EnvironmentInitialContext)?.input ?? 'pointer'
  return useSyncExternalStore(
    subscribeInput,
    () => (matches(COARSE_POINTER_QUERY) ? 'touch' : 'pointer'),
    () => initial
  )
}

export function useDisplayMode(): DisplayMode {
  return useSyncExternalStore(
    subscribeDisplay,
    () =>
      matches(STANDALONE_QUERY) ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
        ? 'standalone'
        : 'browser',
    () => 'browser'
  )
}

/** Read from `data-perf`, which the environment script sets before paint. */
export function usePerfTier(): PerfTier {
  return useSyncExternalStore(
    subscribePerf,
    () =>
      PERF_TIERS_ENABLED &&
      document.documentElement.getAttribute('data-perf') === 'lite'
        ? 'lite'
        : 'full',
    () => 'full'
  )
}

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeMotion,
    () => matches(REDUCED_MOTION_QUERY),
    () => false
  )
}

/** All four environment values at once. */
export function useEnvironment() {
  return {
    input: useInputModality(),
    display: useDisplayMode(),
    perf: usePerfTier(),
    reducedMotion: useReducedMotion(),
  }
}

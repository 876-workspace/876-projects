'use client'

import { useEffect, type ReactNode } from 'react'

import {
  COARSE_POINTER_QUERY,
  COMPACT_QUERY,
  MEDIUM_QUERY,
  STANDALONE_QUERY,
  sizeClassForWidth,
} from './breakpoints'
import { EnvironmentInitialContext } from './environment-context'
import { ENV_SIZE_COOKIE, type InitialEnvironment } from './types'

/**
 * Carries the server's environment hint to `useSizeClass()` and keeps the
 * `data-*` attributes on `<html>` current after the first paint. The inline
 * `EnvironmentScript` sets them before paint; this provider follows resizes,
 * pointer changes and installs.
 */
export function EnvironmentProvider({
  initial,
  children,
}: {
  initial: InitialEnvironment
  children: ReactNode
}) {
  useEffect(() => syncEnvironmentAttributes(), [])
  return (
    <EnvironmentInitialContext.Provider value={initial}>
      {children}
    </EnvironmentInitialContext.Provider>
  )
}

function syncEnvironmentAttributes(): () => void {
  if (typeof window.matchMedia !== 'function') return () => {}
  const root = document.documentElement
  const queries = [
    COMPACT_QUERY,
    MEDIUM_QUERY,
    COARSE_POINTER_QUERY,
    STANDALONE_QUERY,
  ].map((query) => window.matchMedia(query))

  const update = () => {
    const size = sizeClassForWidth(window.innerWidth)
    if (root.getAttribute('data-size') !== size) {
      root.setAttribute('data-size', size)
      document.cookie = `${ENV_SIZE_COOKIE}=${size}; path=/; max-age=31536000; samesite=lax`
    }
    root.setAttribute(
      'data-input',
      window.matchMedia(COARSE_POINTER_QUERY).matches ? 'touch' : 'pointer'
    )
    const standalone =
      window.matchMedia(STANDALONE_QUERY).matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    root.setAttribute('data-display', standalone ? 'standalone' : 'browser')
  }

  update()
  for (const query of queries) query.addEventListener('change', update)
  return () => {
    for (const query of queries) query.removeEventListener('change', update)
  }
}

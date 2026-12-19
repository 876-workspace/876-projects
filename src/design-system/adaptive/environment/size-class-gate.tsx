'use client'

import type { ReactNode } from 'react'

import { useIsCompact } from './use-size-class'

/**
 * Renders its children only above compact. For pieces of a page that a phone
 * leaves to the top bar, such as a desktop breadcrumb or a panel's close
 * button. Client components can call `useIsCompact` directly instead.
 */
export function RegularOnly({ children }: { children: ReactNode }) {
  return useIsCompact() ? null : children
}

/** Renders its children only on compact. */
export function CompactOnly({ children }: { children: ReactNode }) {
  return useIsCompact() ? children : null
}

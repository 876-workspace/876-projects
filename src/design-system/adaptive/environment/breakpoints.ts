import type { SizeClass } from './types'

/** Smallest width, in CSS pixels, of each size class above `compact`. */
export const SIZE_BREAKPOINTS = { medium: 768, expanded: 1024 } as const

export function sizeClassForWidth(width: number): SizeClass {
  if (width < SIZE_BREAKPOINTS.medium) return 'compact'
  if (width < SIZE_BREAKPOINTS.expanded) return 'medium'
  return 'expanded'
}

/** Media queries that change when the size class changes. */
export const COMPACT_QUERY = `(max-width: ${SIZE_BREAKPOINTS.medium - 0.02}px)`
export const MEDIUM_QUERY = `(max-width: ${SIZE_BREAKPOINTS.expanded - 0.02}px)`
export const COARSE_POINTER_QUERY = '(pointer: coarse)'
export const STANDALONE_QUERY = '(display-mode: standalone)'

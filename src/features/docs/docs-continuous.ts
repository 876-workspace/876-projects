import type { DocsSetMenu } from '@876/projects/contracts'

import { flattenSetMenu } from './docs-catalog.js'
import { docsPageHref } from './docs-tree.js'

/** Initial SSR window size in continuous reference mode: [target, next_1, next_2] (spec §5.2). */
export const CONTINUOUS_SSR_WINDOW = 3
/** Number of pages fetched per incremental scroll batch (spec §5.2). */
export const CONTINUOUS_FETCH_BATCH = 2
/** Maximum keys accepted by a single `/fragment` API call. */
export const CONTINUOUS_FRAGMENT_MAX_KEYS = 6
/** Sentinel rootMargin for incremental client loading (spec §5.2). */
export const CONTINUOUS_SENTINEL_ROOT_MARGIN = '600px 0px'
/** Loaded section count above which off-screen sections collapse to placeholders (spec §5.2 [inferred]). */
export const CONTINUOUS_VIRTUALIZE_THRESHOLD = 40
/** Sections further than this many items from the active section collapse when over threshold (spec §5.2 [inferred]). */
export const CONTINUOUS_KEEP_RADIUS = 20
/** Fallback height in px for a collapsed section that has not yet been measured. */
export const CONTINUOUS_DEFAULT_PLACEHOLDER_HEIGHT = 480

/** One unique page in linear reading order for continuous reference mode (spec §5.2). */
export type DocsContinuousManifestItem = {
  pageId: string
  pageKey: string
  canonicalPath: string
  label: string
}

/** Stable DOM / scroll-spy id for a page section in continuous reference mode. */
export function continuousPageSectionId(pageKey: string): string {
  return `page:${pageKey}`
}

/**
 * Prefix for internal block ids (`#parameters`, `#returns`, …) inside a
 * continuous page. Empty for the deep-linked target page so its `#block`
 * links keep working unchanged.
 */
export function continuousIdPrefix(
  pageKey: string,
  isTarget: boolean
): string {
  if (isTarget) return ''
  return `${pageKey.replace(/[^a-zA-Z0-9_-]+/g, '-')}--`
}

/**
 * Builds the flat, deduplicated page manifest from `DocsSetMenu` in linear
 * reading order (spec §5.2). Multiple anchored menu entries pointing at the
 * same page appear once at their first position.
 */
export function buildContinuousManifest(
  menu: DocsSetMenu,
  base: string
): DocsContinuousManifestItem[] {
  const seen = new Set<string>()
  const result: DocsContinuousManifestItem[] = []
  for (const item of flattenSetMenu(menu)) {
    if (seen.has(item.pageId)) continue
    seen.add(item.pageId)
    result.push({
      pageId: item.pageId,
      pageKey: item.pageKey,
      canonicalPath: docsPageHref(base, item.pageKey),
      label: item.label ?? item.title,
    })
  }
  return result
}

/**
 * Computes the initial SSR window `[target, next_1, next_2]` (spec §5.2).
 * Returns `targetIndex: -1` if the page is not part of the manifest.
 */
export function initialContinuousWindow(
  manifest: readonly DocsContinuousManifestItem[],
  target: { pageId?: string; pageKey?: string },
  windowSize = CONTINUOUS_SSR_WINDOW
): {
  targetIndex: number
  endIndex: number
  windowItems: DocsContinuousManifestItem[]
} {
  const targetIndex = manifest.findIndex(
    (item) =>
      (target.pageId !== undefined && item.pageId === target.pageId) ||
      (target.pageKey !== undefined && item.pageKey === target.pageKey)
  )
  if (targetIndex === -1)
    return { targetIndex: -1, endIndex: 0, windowItems: [] }
  const endIndex = Math.min(manifest.length, targetIndex + windowSize)
  return {
    targetIndex,
    endIndex,
    windowItems: manifest.slice(targetIndex, endIndex),
  }
}

/**
 * Next batch of page keys to fetch when scrolling up (`before`) or down
 * (`after`) in continuous reference mode.
 */
export function nextContinuousBatch(
  manifest: readonly DocsContinuousManifestItem[],
  startIndex: number,
  endIndex: number,
  direction: 'before' | 'after',
  batchSize = CONTINUOUS_FETCH_BATCH
): {
  keys: string[]
  nextStartIndex: number
  nextEndIndex: number
} {
  if (direction === 'before') {
    const nextStartIndex = Math.max(0, startIndex - batchSize)
    const slice = manifest.slice(nextStartIndex, startIndex)
    return {
      keys: slice.map((item) => item.pageKey),
      nextStartIndex,
      nextEndIndex: endIndex,
    }
  }
  const nextEndIndex = Math.min(manifest.length, endIndex + batchSize)
  const slice = manifest.slice(endIndex, nextEndIndex)
  return {
    keys: slice.map((item) => item.pageKey),
    nextStartIndex: startIndex,
    nextEndIndex,
  }
}

/**
 * Whether a loaded section at `index` should collapse to a fixed-height
 * placeholder to bound DOM size on huge catalogs (spec §5.2 [inferred]):
 * keep all sections in DOM up to 40; above 40, collapse sections >20 away
 * from `activeIndex`.
 */
export function shouldCollapseSection(
  loadedCount: number,
  index: number,
  activeIndex: number
): boolean {
  if (loadedCount <= CONTINUOUS_VIRTUALIZE_THRESHOLD) return false
  if (activeIndex < 0) return false
  return Math.abs(index - activeIndex) > CONTINUOUS_KEEP_RADIUS
}

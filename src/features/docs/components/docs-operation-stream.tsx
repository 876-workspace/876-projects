'use client'

import {
  Children,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'

import { useDocsScroll } from './docs-scroll-context.js'

/** Initial hydrated cards for large generated snapshots (spec §5.2). */
export const INITIAL_OPERATION_WINDOW = 12
/** Cards revealed per scroll batch when streaming remaining operations. */
export const OPERATION_BATCH_SIZE = 12
const STREAM_ROOT_MARGIN = '600px 0px'

function currentHashId(): string | null {
  if (typeof window === 'undefined') return null
  const raw = window.location.hash
  if (!raw || raw === '#') return null
  try {
    return decodeURIComponent(raw.slice(1))
  } catch {
    return raw.slice(1)
  }
}

function subscribeHash(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange)
  window.addEventListener('popstate', onChange)
  return () => {
    window.removeEventListener('hashchange', onChange)
    window.removeEventListener('popstate', onChange)
  }
}

function useHashAnchor(): string | null {
  return useSyncExternalStore(subscribeHash, currentHashId, () => null)
}

/**
 * Caps initial hydrated operation/tool cards for large single-page generated
 * snapshots (`openapi`, `mcp-tool-registry`) and streams remaining cards on
 * scroll, while revealing any deep-linked or sidebar-selected `#anchor`
 * immediately (spec §5.2). Small snapshots (`<= 12` items) render in full with
 * no sentinel overhead.
 */
export function DocsOperationStream({
  ids,
  children,
  initialCap = INITIAL_OPERATION_WINDOW,
  batchSize = OPERATION_BATCH_SIZE,
}: {
  ids: readonly string[]
  children: ReactNode
  initialCap?: number
  batchSize?: number
}) {
  const items = Children.toArray(children)
  const total = items.length
  const [visibleCount, setVisibleCount] = useState(() =>
    Math.min(total, initialCap)
  )
  const sentinelRef = useRef<HTMLDivElement>(null)
  const { registerExpander } = useDocsScroll()
  const hashAnchor = useHashAnchor()

  // Sidebar / TOC jump expander: reveal any deferred anchor on demand.
  useEffect(() => {
    if (total <= initialCap) return
    return registerExpander((anchorId) => {
      const index = ids.indexOf(anchorId)
      if (index === -1) return false
      const needed = Math.min(total, index + 3)
      setVisibleCount((current) => (needed > current ? needed : current))
      return true
    })
  }, [ids, total, initialCap, registerExpander])

  const hashIndex =
    total > initialCap && hashAnchor ? ids.indexOf(hashAnchor) : -1
  const hashNeeded = hashIndex !== -1 ? Math.min(total, hashIndex + 3) : 0
  const shown = Math.min(
    total,
    Math.max(visibleCount, hashNeeded, Math.min(total, initialCap))
  )

  // Stream remaining operations as the reader nears the bottom.
  useEffect(() => {
    if (shown >= total) return
    const node = sentinelRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting))
          setVisibleCount((current) =>
            Math.min(total, Math.max(current, shown) + batchSize)
          )
      },
      { rootMargin: STREAM_ROOT_MARGIN }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [shown, total, batchSize])

  const remaining = total - shown

  return (
    <>
      {items.slice(0, shown)}
      {remaining > 0 ? (
        <div
          ref={sentinelRef}
          data-operation-stream-sentinel=""
          className="border-line mt-6 border-t pt-4"
        >
          <button
            type="button"
            onClick={() =>
              setVisibleCount((current) =>
                Math.min(total, Math.max(current, shown) + batchSize)
              )
            }
            className="focus-visible:outline-info text-fg-muted hover:text-fg text-small rounded-md px-2 py-1 focus-visible:outline-2"
          >
            Show more ({remaining} remaining)
          </button>
        </div>
      ) : null}
    </>
  )
}

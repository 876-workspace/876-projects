'use client'

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { DocsPageDetail } from '@876/projects/contracts'

import {
  CONTINUOUS_DEFAULT_PLACEHOLDER_HEIGHT,
  CONTINUOUS_FETCH_BATCH,
  CONTINUOUS_SENTINEL_ROOT_MARGIN,
  continuousIdPrefix,
  continuousPageSectionId,
  nextContinuousBatch,
  shouldCollapseSection,
  type DocsContinuousManifestItem,
} from '../docs-continuous.js'
import { buildDocsPageView } from '../docs-page-view.js'
import { docsPageHref } from '../docs-tree.js'
import { unitMetaFromPage } from '../docs-units.js'
import { extractPageMarkdocAsideExamples } from '../markdoc/extract-examples.js'
import { DocsDetail } from './docs-detail.js'
import type { DocsFeatureLinkField } from './docs-feature-links.js'
import { docsGeneratedCodeExamples } from './docs-reference.js'
import { DocsScrollSection, useDocsScroll } from './docs-scroll-context.js'

type FragmentItem = {
  pageKey: string
  detail: DocsPageDetail
}

type FragmentResponse = {
  data?: { items?: FragmentItem[] } | null
  items?: FragmentItem[]
}

function stripHash(href: string): string {
  const at = href.indexOf('#')
  return at === -1 ? href : href.slice(0, at)
}

type ContinuousPageProps = {
  detail: DocsPageDetail
  pageKey: string
  isPrimary: boolean
  base: string
  canMaintain: boolean
  linkedFields?: Partial<Record<DocsFeatureLinkField, ReactNode>>
  collapsed: boolean
  placeholderHeight: number
  registerNode: (pageKey: string, node: HTMLElement | null) => void
}

const ContinuousPage = memo(function ContinuousPage({
  detail,
  pageKey,
  isPrimary,
  base,
  canMaintain,
  linkedFields,
  collapsed,
  placeholderHeight,
  registerNode,
}: ContinuousPageProps) {
  const { unit, continuous, pageExamples, sectionId, canonicalHref } = useMemo(
    () => {
      const unit = unitMetaFromPage(detail.page)
      const idPrefix = continuousIdPrefix(pageKey, isPrimary)
      const authoredExamples = buildDocsPageView(detail, unit).examples
      const markdocExamples =
        authoredExamples.length > 0
          ? []
          : extractPageMarkdocAsideExamples(detail)
      const pageExamples =
        authoredExamples.length > 0
          ? authoredExamples
          : markdocExamples.length > 0
            ? markdocExamples
            : docsGeneratedCodeExamples(detail)
      return {
        unit,
        continuous: { idPrefix, isPrimary },
        pageExamples,
        sectionId: continuousPageSectionId(pageKey),
        canonicalHref: docsPageHref(base, pageKey),
      }
    },
    [detail, base, pageKey, isPrimary]
  )

  const setNodeRef = useCallback(
    (node: HTMLDivElement | null) => {
      registerNode(pageKey, node)
    },
    [registerNode, pageKey]
  )

  return (
    <DocsScrollSection
      id={sectionId}
      sectionKey={pageKey}
      title={detail.page.title}
      depth={1}
      canonicalHref={canonicalHref}
      examples={pageExamples}
      className="border-line scroll-mt-24 border-t pt-12 first:border-t-0 first:pt-0"
    >
      {collapsed ? (
        <div
          data-collapsed-section={pageKey}
          style={{ minHeight: `${placeholderHeight}px` }}
          aria-hidden="true"
        />
      ) : (
        <div ref={setNodeRef}>
          <DocsDetail
            detail={detail}
            unit={unit}
            canMaintain={canMaintain}
            linkedFields={linkedFields}
            continuous={continuous}
          />
        </div>
      )}
    </DocsScrollSection>
  )
})

/**
 * Continuous reference reader (`set.reference === true`, spec §5.2).
 *
 * Starts with the SSR-rendered 3-section window `[target, next_1, next_2]`,
 * then incrementally loads previous/next pages via
 * `GET /api/projects/:projectId/docs/fragment?keys=...` as top/bottom
 * sentinels enter a 600 px margin. Prepends preserve scroll position using
 * `overflow-anchor` plus an explicit `scrollHeight` delta fallback, and huge
 * catalogs (>40 loaded sections) collapse sections >20 items away to
 * fixed-height placeholders.
 */
export function DocsContinuousReader({
  projectId,
  base,
  manifest,
  initialPages,
  initialStartIndex,
  initialEndIndex,
  targetKey,
  canMaintain = false,
  linkedFields,
  batchSize = CONTINUOUS_FETCH_BATCH,
}: {
  projectId: string
  base: string
  manifest: readonly DocsContinuousManifestItem[]
  initialPages: readonly DocsPageDetail[]
  initialStartIndex: number
  initialEndIndex: number
  targetKey: string
  canMaintain?: boolean
  linkedFields?: Partial<Record<DocsFeatureLinkField, ReactNode>>
  batchSize?: number
}) {
  const [loadedByKey, setLoadedByKey] = useState<Map<string, DocsPageDetail>>(
    () => new Map(initialPages.map((detail) => [detail.page.key, detail]))
  )
  const [startIndex, setStartIndex] = useState(initialStartIndex)
  const [endIndex, setEndIndex] = useState(initialEndIndex)
  const [loadingBefore, setLoadingBefore] = useState(false)
  const [loadingAfter, setLoadingAfter] = useState(false)
  const [beforeError, setBeforeError] = useState<string | null>(null)
  const [afterError, setAfterError] = useState<string | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)
  const topSentinelRef = useRef<HTMLDivElement>(null)
  const bottomSentinelRef = useRef<HTMLDivElement>(null)
  const loadingBeforeRef = useRef(false)
  const loadingAfterRef = useRef(false)
  const startIndexRef = useRef(startIndex)
  const endIndexRef = useRef(endIndex)

  const pendingPrependRef = useRef<{
    startIndex: number
    beforeHeight: number
    beforeScrollY: number
  } | null>(null)
  const controllersRef = useRef(new Set<AbortController>())
  const sectionNodesRef = useRef(new Map<string, HTMLElement>())
  const [measuredHeights, setMeasuredHeights] = useState<
    Record<string, number>
  >({})

  const registerNode = useCallback(
    (pageKey: string, node: HTMLElement | null) => {
      if (node) sectionNodesRef.current.set(pageKey, node)
      else sectionNodesRef.current.delete(pageKey)
    },
    []
  )

  const { activeId, activeSection, holdActive } = useDocsScroll()
  const activeIdRef = useRef(activeId)

  useEffect(() => {
    startIndexRef.current = startIndex
    endIndexRef.current = endIndex
    activeIdRef.current = activeId
  }, [startIndex, endIndex, activeId])

  useEffect(() => {
    const controllers = controllersRef.current
    return () => {
      for (const controller of controllers) controller.abort()
      controllers.clear()
    }
  }, [])

  const fetchBatch = useCallback(
    async (direction: 'before' | 'after') => {
      const busyRef =
        direction === 'before' ? loadingBeforeRef : loadingAfterRef
      if (busyRef.current) return
      const { keys, nextStartIndex, nextEndIndex } = nextContinuousBatch(
        manifest,
        startIndexRef.current,
        endIndexRef.current,
        direction,
        batchSize
      )
      if (keys.length === 0) return

      busyRef.current = true
      if (direction === 'before') {
        setLoadingBefore(true)
        setBeforeError(null)
      } else {
        setLoadingAfter(true)
        setAfterError(null)
      }

      const controller = new AbortController()
      controllersRef.current.add(controller)
      try {
        const url = `/api/projects/${encodeURIComponent(projectId)}/docs/fragment?keys=${encodeURIComponent(keys.join(','))}`
        const response = await fetch(url, {
          signal: controller.signal,
          headers: { accept: 'application/json' },
        })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const payload = (await response.json()) as FragmentResponse
        const rawItems = payload.data?.items ?? payload.items
        const items = Array.isArray(rawItems) ? rawItems : []

        if (direction === 'before') {
          pendingPrependRef.current = {
            startIndex: startIndexRef.current,
            beforeHeight: containerRef.current?.scrollHeight ?? 0,
            beforeScrollY: window.scrollY,
          }
          if (activeIdRef.current) holdActive(activeIdRef.current)
        }

        setLoadedByKey((previous) => {
          if (items.length === 0) return previous
          const next = new Map(previous)
          for (const item of items)
            if (item?.detail?.page?.key) next.set(item.detail.page.key, item.detail)
          return next
        })
        if (direction === 'before') setStartIndex(nextStartIndex)
        else setEndIndex(nextEndIndex)
      } catch (error) {
        if (controller.signal.aborted) return
        const message =
          error instanceof Error ? error.message : 'Failed to load section.'
        if (direction === 'before') setBeforeError(message)
        else setAfterError(message)
      } finally {
        controllersRef.current.delete(controller)
        busyRef.current = false
        if (direction === 'before') setLoadingBefore(false)
        else setLoadingAfter(false)
      }
    },
    [manifest, projectId, batchSize, holdActive]
  )

  // Prepend anchoring (spec §5.2): preserve scroll position when inserting
  // previous sections above the viewport (overflow-anchor + explicit fallback).
  useLayoutEffect(() => {
    const pending = pendingPrependRef.current
    if (!pending || startIndex === pending.startIndex) return
    pendingPrependRef.current = null
    const afterHeight =
      containerRef.current?.scrollHeight ?? pending.beforeHeight
    const delta = afterHeight - pending.beforeHeight
    if (delta > 0 && Math.abs(window.scrollY - pending.beforeScrollY) < 2) {
      window.scrollBy?.(0, delta)
    }
  }, [startIndex])

  // Top sentinel: load previous sections as reader nears top of loaded window.
  useEffect(() => {
    if (startIndex <= 0 || beforeError) return
    const node = topSentinelRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting))
          void fetchBatch('before')
      },
      { rootMargin: CONTINUOUS_SENTINEL_ROOT_MARGIN }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [startIndex, beforeError, fetchBatch])

  // Bottom sentinel: load next sections as reader nears bottom of loaded window.
  useEffect(() => {
    if (endIndex >= manifest.length || afterError) return
    const node = bottomSentinelRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting))
          void fetchBatch('after')
      },
      { rootMargin: CONTINUOUS_SENTINEL_ROOT_MARGIN }
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [endIndex, manifest.length, afterError, fetchBatch])

  const renderedPages = useMemo(() => {
    const list: DocsPageDetail[] = []
    for (const item of manifest.slice(startIndex, endIndex)) {
      const detail = loadedByKey.get(item.pageKey)
      if (detail) list.push(detail)
    }
    return list
  }, [manifest, startIndex, endIndex, loadedByKey])

  const activeIndex = useMemo(() => {
    if (renderedPages.length === 0) return -1
    if (activeId) {
      const byId = renderedPages.findIndex(
        (detail) => continuousPageSectionId(detail.page.key) === activeId
      )
      if (byId !== -1) return byId
    }
    if (activeSection?.canonicalHref) {
      const pathOnly = stripHash(activeSection.canonicalHref)
      const byHref = renderedPages.findIndex(
        (detail) => docsPageHref(base, detail.page.key) === pathOnly
      )
      if (byHref !== -1) return byHref
    }
    const byTarget = renderedPages.findIndex(
      (detail) => detail.page.key === targetKey
    )
    return byTarget !== -1 ? byTarget : 0
  }, [renderedPages, activeId, activeSection, base, targetKey])

  // Record rendered heights so far-away sections collapse without scroll jump.
  useEffect(() => {
    const capture = () => {
      const updates: Record<string, number> = {}
      let changed = false
      for (const [pageKey, node] of sectionNodesRef.current.entries()) {
        const height = Math.round(node.getBoundingClientRect().height)
        if (height > 0) {
          updates[pageKey] = height
          changed = true
        }
      }
      if (!changed) return
      setMeasuredHeights((previous) => {
        let differs = false
        for (const [key, value] of Object.entries(updates)) {
          if (previous[key] !== value) {
            differs = true
            break
          }
        }
        return differs ? { ...previous, ...updates } : previous
      })
    }
    if (typeof ResizeObserver !== 'undefined') {
      const resizeObserver = new ResizeObserver(capture)
      for (const node of sectionNodesRef.current.values())
        resizeObserver.observe(node)
      return () => resizeObserver.disconnect()
    }
    const frame = window.requestAnimationFrame(capture)
    return () => window.cancelAnimationFrame(frame)
  }, [renderedPages.length, activeIndex])

  const hasBefore = startIndex > 0
  const hasAfter = endIndex < manifest.length

  return (
    <div
      ref={containerRef}
      data-type="multi-page-reference"
      style={{ overflowAnchor: 'auto' }}
      className="flex min-w-0 flex-col gap-12"
    >
      {hasBefore ? (
        <div
          ref={topSentinelRef}
          data-continuous-sentinel="top"
          className="flex items-center justify-between gap-2 pb-2"
        >
          {beforeError ? (
            <button
              type="button"
              onClick={() => void fetchBatch('before')}
              className="focus-visible:outline-info text-fg-muted hover:text-fg text-small rounded-md px-2 py-1 underline underline-offset-4 focus-visible:outline-2"
            >
              Could not load previous section. Retry
            </button>
          ) : (
            <button
              type="button"
              disabled={loadingBefore}
              onClick={() => void fetchBatch('before')}
              aria-live="polite"
              className="focus-visible:outline-info text-fg-muted hover:text-fg text-small rounded-md px-2 py-1 focus-visible:outline-2 disabled:opacity-60"
            >
              {loadingBefore
                ? 'Loading previous section…'
                : 'Load previous section'}
            </button>
          )}
        </div>
      ) : null}

      <div className="flex min-w-0 flex-col gap-16">
        {renderedPages.map((detail, index) => {
          const pageKey = detail.page.key
          const isPrimary = pageKey === targetKey
          const collapsed = shouldCollapseSection(
            renderedPages.length,
            index,
            activeIndex
          )
          const placeholderHeight = collapsed
            ? (measuredHeights[pageKey] ?? CONTINUOUS_DEFAULT_PLACEHOLDER_HEIGHT)
            : CONTINUOUS_DEFAULT_PLACEHOLDER_HEIGHT

          return (
            <ContinuousPage
              key={pageKey}
              detail={detail}
              pageKey={pageKey}
              isPrimary={isPrimary}
              base={base}
              canMaintain={canMaintain}
              linkedFields={isPrimary ? linkedFields : undefined}
              collapsed={collapsed}
              placeholderHeight={placeholderHeight}
              registerNode={registerNode}
            />
          )
        })}
      </div>

      {hasAfter ? (
        <div
          ref={bottomSentinelRef}
          data-continuous-sentinel="bottom"
          className="border-line flex items-center justify-between gap-2 border-t pt-4"
        >
          {afterError ? (
            <button
              type="button"
              onClick={() => void fetchBatch('after')}
              className="focus-visible:outline-info text-fg-muted hover:text-fg text-small rounded-md px-2 py-1 underline underline-offset-4 focus-visible:outline-2"
            >
              Could not load next section. Retry
            </button>
          ) : (
            <button
              type="button"
              disabled={loadingAfter}
              onClick={() => void fetchBatch('after')}
              aria-live="polite"
              className="focus-visible:outline-info text-fg-muted hover:text-fg text-small rounded-md px-2 py-1 focus-visible:outline-2 disabled:opacity-60"
            >
              {loadingAfter ? 'Loading next section…' : 'Load next section'}
            </button>
          )}
        </div>
      ) : null}
    </div>
  )
}

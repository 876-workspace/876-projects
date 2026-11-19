'use client'

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import { continuousIdPrefix } from '../docs-continuous.js'
import type { DocsPanelExample } from '../docs-page-view.js'

/** Header clearance at the top, a trigger band in the upper third (spec §5.1). */
export const SCROLL_SPY_ROOT_MARGIN = '-88px 0px -65% 0px'
export const SCROLL_SPY_THRESHOLD = [0, 0.25]
/** Fallback while scrolling fast between gaps: the last section above this line. */
export const SCROLL_SPY_FALLBACK_TOP = 96
/** Above this scroll offset the first section is active. */
export const SCROLL_SPY_TOP_OF_PAGE = 24
/** How long a click on a menu or contents entry holds the active item. */
export const SCROLL_SPY_CLICK_LOCK_MS = 700

/** What a section tells the reader about itself (spec §5.1). */
export type DocsScrollSectionMeta = {
  id: string
  title: string
  depth: number
  /** The section's own URL (continuous reference mode). */
  canonicalHref?: string
  /**
   * The section's code examples. Undefined: the section has none of its own
   * and the panel keeps the enclosing section's; an empty list clears it.
   */
  examples?: readonly DocsPanelExample[]
}

/** One registered section as the picker sees it, in document order. */
export type DocsSpyEntry = {
  id: string
  /** `getBoundingClientRect().top`. */
  top: number
  intersecting: boolean
  /** The nearest registered section that contains this one. */
  parentId?: string | null
}

/**
 * The active section (spec §5.1). Near the top of the page the first section;
 * otherwise the topmost intersecting section, skipping a section that
 * contains another intersecting one (a page holding its operations); when
 * nothing intersects, the last section whose top is at or above 96 px; and
 * before any section reaches that line, the first.
 */
export function pickActiveSection(
  entries: readonly DocsSpyEntry[],
  scrollY: number
): string | null {
  if (entries.length === 0) return null
  if (scrollY < SCROLL_SPY_TOP_OF_PAGE) return entries[0]!.id
  const intersecting = entries.filter((entry) => entry.intersecting)
  const parents = new Set(
    intersecting.map((entry) => entry.parentId).filter(Boolean)
  )
  const leaves = intersecting.filter((entry) => !parents.has(entry.id))
  if (leaves.length > 0)
    return leaves.reduce((top, entry) => (entry.top < top.top ? entry : top))
      .id
  let passed: DocsSpyEntry | null = null
  for (const entry of entries)
    if (entry.top <= SCROLL_SPY_FALLBACK_TOP) passed = entry
  return (passed ?? entries[0]!).id
}

/** Whether a click lock set until `lockedUntil` still holds at `now`. */
export function isSpyLocked(lockedUntil: number, now: number): boolean {
  return now < lockedUntil
}

/**
 * The code examples for the active section (spec §5.3): its own, else the
 * nearest enclosing ancestor section's that has its own (an operation's
 * examples cover headings nested inside it, never sibling or later sections),
 * else the page's fallback.
 */
export function panelExamplesFor(
  sections: readonly DocsScrollSectionMeta[],
  activeId: string | null,
  fallback: readonly DocsPanelExample[]
): { sourceId: string | null; examples: readonly DocsPanelExample[] } {
  const index = activeId
    ? sections.findIndex((section) => section.id === activeId)
    : -1
  if (index < 0) return { sourceId: null, examples: fallback }
  const active = sections[index]!
  if (active.examples) return { sourceId: active.id, examples: active.examples }
  let maxAncestorDepth = active.depth
  for (let at = index - 1; at >= 0; at -= 1) {
    const candidate = sections[at]!
    if (candidate.depth >= maxAncestorDepth) continue
    maxAncestorDepth = candidate.depth
    if (candidate.examples)
      return { sourceId: candidate.id, examples: candidate.examples }
  }
  return { sourceId: null, examples: fallback }
}

/** Path, query and hash of a location. */
export function locationHref(
  location: Pick<Location, 'pathname' | 'search' | 'hash'>
): string {
  return `${location.pathname}${location.search}${location.hash}`
}

/**
 * The address for a section reached by scrolling (spec §5.4): its canonical
 * URL with the current query (`?lang=` and friends) kept, the hash from the
 * canonical URL.
 */
export function continuousSectionHref(
  canonicalHref: string,
  currentSearch: string
): string {
  const hashAt = canonicalHref.indexOf('#')
  const path = hashAt === -1 ? canonicalHref : canonicalHref.slice(0, hashAt)
  const hash = hashAt === -1 ? '' : canonicalHref.slice(hashAt)
  const pathOnly = path.split('?')[0]!
  return `${pathOnly}${currentSearch}${hash}`
}

/**
 * Replaces the address without a history entry, and only when it changes,
 * so scrolling through a reference never spams history (spec §5.4).
 */
export function replaceDocsUrl(href: string): boolean {
  if (typeof window === 'undefined') return false
  if (locationHref(window.location) === href) return false
  window.history.replaceState(null, '', href)
  return true
}

/** Smooth scrolling unless the reader asked for reduced motion. */
export function docsScrollBehavior(): ScrollBehavior {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth'
  } catch {
    return 'smooth'
  }
}

function hashId(hash: string): string | null {
  if (!hash || hash === '#') return null
  try {
    return decodeURIComponent(hash.slice(1))
  } catch {
    return hash.slice(1)
  }
}

function splitHref(href: string): { path: string; hash: string } {
  const at = href.indexOf('#')
  return at === -1
    ? { path: href, hash: '' }
    : { path: href.slice(0, at), hash: href.slice(at) }
}

function sameExamples(
  a: readonly DocsPanelExample[] | undefined,
  b: readonly DocsPanelExample[] | undefined
): boolean {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i]!
    const right = b[i]!
    if (
      left.language !== right.language ||
      left.title !== right.title ||
      left.code !== right.code ||
      left.method !== right.method ||
      left.path !== right.path ||
      left.call !== right.call ||
      left.response !== right.response ||
      (left.statuses?.join(',') ?? '') !== (right.statuses?.join(',') ?? '')
    )
      return false
  }
  return true
}

function sameMeta(
  a: DocsScrollSectionMeta,
  b: DocsScrollSectionMeta
): boolean {
  return (
    a.id === b.id &&
    a.title === b.title &&
    a.depth === b.depth &&
    a.canonicalHref === b.canonicalHref &&
    sameExamples(a.examples, b.examples)
  )
}

type Registered = { meta: DocsScrollSectionMeta; element: HTMLElement }
type AnchorExpander = (anchorId: string) => boolean

type DocsScrollValue = {
  /** Continuous reference mode: the address and menu follow the section. */
  continuous: boolean
  activeId: string | null
  activeSection: DocsScrollSectionMeta | null
  /** Registered sections in document order. */
  sections: readonly DocsScrollSectionMeta[]
  register: (meta: DocsScrollSectionMeta, element: HTMLElement) => () => void
  unregister: (id: string, element: HTMLElement) => void
  /** Registers an expander that can mount a deferred anchor on demand. */
  registerExpander: (expander: AnchorExpander) => () => void
  /** Holds `id` active for the click-lock duration without scrolling. */
  holdActive: (id: string) => void
  /**
   * Scrolls to a section already on the page and holds it active for the
   * click lock. Returns false when the target is not on the page.
   */
  jumpTo: (
    target: { id?: string; href?: string },
    history: 'push' | 'none'
  ) => boolean
}

const NO_SCROLL: DocsScrollValue = {
  continuous: false,
  activeId: null,
  activeSection: null,
  sections: [],
  register: () => () => {},
  unregister: () => {},
  registerExpander: () => () => {},
  holdActive: () => {},
  jumpTo: () => false,
}

const DocsScrollContext = createContext<DocsScrollValue>(NO_SCROLL)

export function useDocsScroll(): DocsScrollValue {
  return useContext(DocsScrollContext)
}

function documentOrder(a: Registered, b: Registered): number {
  if (a.element === b.element) return 0
  return a.element.compareDocumentPosition(b.element) &
    Node.DOCUMENT_POSITION_FOLLOWING
    ? -1
    : 1
}

function isVisibleSection(element: HTMLElement, hasLayout: boolean): boolean {
  if (element.closest('[hidden], details:not([open])')) return false
  return !hasLayout || element.getClientRects().length > 0
}

/**
 * Scroll-spy for one Docs page (spec §5.1). Sections register themselves;
 * one IntersectionObserver plus a frame-throttled scroll listener pick the
 * active one. The server render marks `initialActiveId` (the first section,
 * or the deep-linked target) so the first section is current without
 * JavaScript. In continuous mode the address follows the active section with
 * `replaceState`.
 */
export function DocsScrollProvider({
  children,
  continuous = false,
  initialActiveId = null,
}: {
  children: ReactNode
  continuous?: boolean
  initialActiveId?: string | null
}) {
  const registry = useRef(new Map<string, Registered>())
  const expanders = useRef(new Set<AnchorExpander>())
  const intersecting = useRef(new Set<string>())
  const lockedUntil = useRef(0)
  const lockTimer = useRef<number | null>(null)
  const observer = useRef<IntersectionObserver | null>(null)
  const skipUrlSyncFor = useRef<string | null>(initialActiveId)
  const [sections, setSections] = useState<readonly DocsScrollSectionMeta[]>([])
  const [activeId, setActiveId] = useState<string | null>(initialActiveId)

  const ordered = useCallback(
    () => [...registry.current.values()].sort(documentOrder),
    []
  )

  const syncSections = useCallback(() => {
    setSections(ordered().map((entry) => entry.meta))
  }, [ordered])

  const recompute = useCallback(() => {
    if (isSpyLocked(lockedUntil.current, Date.now())) return
    const all = ordered()
    const hasLayout = all.some(
      (entry) => entry.element.getClientRects().length > 0
    )
    const registered = all.filter((entry) =>
      isVisibleSection(entry.element, hasLayout)
    )
    const ids = new Set(registered.map((entry) => entry.meta.id))
    const entries: DocsSpyEntry[] = registered.map(({ meta, element }) => {
      const parent = element.parentElement?.closest<HTMLElement>(
        '[data-docs-section]'
      )
      const parentId = parent?.getAttribute('data-docs-section') ?? null
      return {
        id: meta.id,
        top: element.getBoundingClientRect().top,
        intersecting: intersecting.current.has(meta.id),
        parentId: parentId && ids.has(parentId) ? parentId : null,
      }
    })
    const next = pickActiveSection(entries, window.scrollY)
    if (next) setActiveId((current) => (current === next ? current : next))
  }, [ordered])

  const unregister = useCallback(
    (id: string, element: HTMLElement) => {
      const current = registry.current.get(id)
      if (current?.element === element) {
        registry.current.delete(id)
        intersecting.current.delete(id)
        observer.current?.unobserve(element)
        syncSections()
      }
    },
    [syncSections]
  )

  const register = useCallback(
    (meta: DocsScrollSectionMeta, element: HTMLElement) => {
      const existing = registry.current.get(meta.id)
      const sameElement = existing?.element === element
      if (sameElement && sameMeta(existing.meta, meta)) {
        return () => unregister(meta.id, element)
      }
      if (existing && !sameElement)
        observer.current?.unobserve(existing.element)
      registry.current.set(meta.id, { meta, element })
      if (!sameElement) observer.current?.observe(element)
      syncSections()
      return () => unregister(meta.id, element)
    },
    [syncSections, unregister]
  )

  const registerExpander = useCallback((expander: AnchorExpander) => {
    expanders.current.add(expander)
    return () => {
      expanders.current.delete(expander)
    }
  }, [])

  const hold = useCallback(
    (id: string) => {
      const scrollYAtHold =
        typeof window === 'undefined' ? 0 : window.scrollY
      lockedUntil.current = Date.now() + SCROLL_SPY_CLICK_LOCK_MS
      setActiveId(id)
      if (lockTimer.current !== null) window.clearTimeout(lockTimer.current)
      lockTimer.current = window.setTimeout(() => {
        lockTimer.current = null
        if (
          !isSpyLocked(lockedUntil.current, Date.now()) &&
          window.scrollY !== scrollYAtHold
        )
          recompute()
      }, SCROLL_SPY_CLICK_LOCK_MS + 20)
    },
    [recompute]
  )

  useEffect(
    () => () => {
      if (lockTimer.current !== null) {
        window.clearTimeout(lockTimer.current)
        lockTimer.current = null
      }
    },
    []
  )

  const jumpTo = useCallback<DocsScrollValue['jumpTo']>(
    (target, history) => {
      const sections = ordered()
      let section: Registered | undefined
      let element: HTMLElement | null = null
      let anchorForExpand: string | null = null

      if (target.id) {
        section = registry.current.get(target.id)
        element = section?.element ?? document.getElementById(target.id)
        anchorForExpand = target.id
      } else if (target.href) {
        section = sections.find(
          (entry) => entry.meta.canonicalHref === target.href
        )
        if (!section) {
          const { path, hash } = splitHref(target.href)
          const page = sections.find(
            (entry) => entry.meta.canonicalHref === path
          )
          if (!page) return false
          const anchor = hashId(hash)
          anchorForExpand = anchor
          const pageKey = page.element.dataset.sectionKey
          const prefix = pageKey ? continuousIdPrefix(pageKey, false) : ''
          const prefixed =
            anchor && prefix
              ? document.getElementById(`${prefix}${anchor}`)
              : null
          const unprefixed = anchor ? document.getElementById(anchor) : null
          const inner =
            prefixed && page.element.contains(prefixed)
              ? prefixed
              : unprefixed && page.element.contains(unprefixed)
                ? unprefixed
                : null
          if (anchor && !inner) {
            // Try expanding a deferred operation stream on this page.
            let expanded = false
            for (const expand of expanders.current)
              if (expand(anchor)) expanded = true
            if (expanded) {
              const targetHref = continuousSectionHref(
                target.href,
                window.location.search
              )
              hold(anchor)
              if (history === 'push') {
                skipUrlSyncFor.current = anchor
                if (locationHref(window.location) !== targetHref)
                  window.history.pushState(null, '', targetHref)
              }
              window.requestAnimationFrame(() => {
                document
                  .getElementById(anchor)
                  ?.scrollIntoView?.({
                    behavior: docsScrollBehavior(),
                    block: 'start',
                  })
              })
              return true
            }
          }
          element = inner ?? page.element
          section =
            sections
              .filter((entry) => entry.element.contains(element!))
              .at(-1) ?? page
        } else element = section.element
      }

      if (!element && anchorForExpand) {
        let expanded = false
        for (const expand of expanders.current)
          if (expand(anchorForExpand)) expanded = true
        if (expanded) {
          hold(anchorForExpand)
          if (history === 'push') {
            const href =
              target.href
                ? continuousSectionHref(target.href, window.location.search)
                : `${window.location.pathname}${window.location.search}#${encodeURIComponent(anchorForExpand)}`
            skipUrlSyncFor.current = anchorForExpand
            if (locationHref(window.location) !== href)
              window.history.pushState(null, '', href)
          }
          const pendingId = anchorForExpand
          window.requestAnimationFrame(() => {
            document
              .getElementById(pendingId)
              ?.scrollIntoView?.({
                behavior: docsScrollBehavior(),
                block: 'start',
              })
          })
          return true
        }
      }

      if (!element) return false
      const id = section?.meta.id ?? target.id ?? null
      if (id) hold(id)
      element.scrollIntoView?.({
        behavior: docsScrollBehavior(),
        block: 'start',
      })
      if (history === 'push') {
        const rawHref =
          target.href ??
          section?.meta.canonicalHref ??
          `${window.location.pathname}${window.location.search}#${encodeURIComponent(id ?? '')}`
        const href = rawHref.startsWith('#')
          ? `${window.location.pathname}${window.location.search}${rawHref}`
          : target.href || section?.meta.canonicalHref
            ? continuousSectionHref(rawHref, window.location.search)
            : rawHref
        if (id) skipUrlSyncFor.current = id
        if (locationHref(window.location) !== href)
          window.history.pushState(null, '', href)
      }
      return true
    },
    [hold, ordered]
  )

  // One observer for every section; a scroll listener covers the gaps and
  // the top of the page, where the observer may not fire.
  useEffect(() => {
    const intersectingSet = intersecting.current
    let scheduled = false
    let frame = 0
    const schedule = () => {
      if (scheduled) return
      scheduled = true
      frame = window.requestAnimationFrame(() => {
        scheduled = false
        frame = 0
        recompute()
      })
    }
    if (typeof IntersectionObserver !== 'undefined') {
      observer.current = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const id = entry.target.getAttribute('data-docs-section')
            if (!id) continue
            if (entry.isIntersecting) intersectingSet.add(id)
            else intersectingSet.delete(id)
          }
          schedule()
        },
        { rootMargin: SCROLL_SPY_ROOT_MARGIN, threshold: SCROLL_SPY_THRESHOLD }
      )
      for (const { element } of registry.current.values())
        observer.current.observe(element)
    }
    window.addEventListener('scroll', schedule, { passive: true })
    return () => {
      window.removeEventListener('scroll', schedule)
      if (scheduled && frame) window.cancelAnimationFrame(frame)
      observer.current?.disconnect()
      observer.current = null
      intersectingSet.clear()
    }
  }, [recompute])

  // Deep links: hold the hash's section (or, in continuous mode, the section
  // whose URL is the address) so the reader lands on it without flicker and
  // without clobbering the initial #hash. Only hash deep links take the 700 ms
  // click lock so normal page loads respond immediately to scrolling.
  const landed = useRef(false)
  useEffect(() => {
    if (landed.current || registry.current.size === 0) return
    const id = hashId(window.location.hash)
    const sections = ordered()
    const byHash = id ? registry.current.get(id) : undefined
    const domByHash = id ? document.getElementById(id) : null
    if (id && !byHash && !domByHash) {
      let expanded = false
      for (const expand of expanders.current)
        if (expand(id)) expanded = true
      if (expanded) return
    }
    landed.current = true
    const byDomParent = domByHash
      ? sections.filter((entry) => entry.element.contains(domByHash)).at(-1)
      : undefined
    const byUrl = continuous
      ? (sections.find(
          (entry) =>
            entry.meta.canonicalHref ===
            `${window.location.pathname}${window.location.hash}`
        ) ??
        sections.find(
          (entry) => entry.meta.canonicalHref === window.location.pathname
        ))
      : undefined
    const target = byHash ?? byDomParent ?? byUrl
    if (target) {
      skipUrlSyncFor.current = target.meta.id
      const scrollTarget = byHash?.element ?? domByHash
      if (id || scrollTarget) {
        hold(target.meta.id)
        if (scrollTarget) scrollTarget.scrollIntoView?.({ block: 'start' })
      } else {
        setActiveId(target.meta.id)
      }
    }
  }, [sections, continuous, hold, ordered])

  // Back and forward between sections already on the page.
  useEffect(() => {
    if (!continuous) return
    const onPop = () => {
      const href = `${window.location.pathname}${window.location.hash}`
      const sections = ordered()
      const target =
        sections.find((entry) => entry.meta.canonicalHref === href) ??
        sections.find(
          (entry) => entry.meta.canonicalHref === window.location.pathname
        )
      if (!target) return
      skipUrlSyncFor.current = target.meta.id
      hold(target.meta.id)
      target.element.scrollIntoView?.({ block: 'start' })
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [continuous, hold, ordered])

  const activeSection =
    sections.find((section) => section.id === activeId) ?? null

  // Continuous mode: the address follows the section, replacing the entry.
  // Skips the initial landed section (to preserve deep-link #hashes) and any
  // section just pushed via pushState / popstate.
  useEffect(() => {
    if (!continuous || !activeSection?.canonicalHref) return
    if (skipUrlSyncFor.current === activeSection.id) {
      skipUrlSyncFor.current = null
      return
    }
    skipUrlSyncFor.current = null
    replaceDocsUrl(
      continuousSectionHref(activeSection.canonicalHref, window.location.search)
    )
  }, [continuous, activeSection])

  const value = useMemo<DocsScrollValue>(
    () => ({
      continuous,
      activeId,
      activeSection,
      sections,
      register,
      unregister,
      registerExpander,
      holdActive: hold,
      jumpTo,
    }),
    [
      continuous,
      activeId,
      activeSection,
      sections,
      register,
      unregister,
      registerExpander,
      hold,
      jumpTo,
    ]
  )
  return (
    <DocsScrollContext.Provider value={value}>
      {children}
    </DocsScrollContext.Provider>
  )
}

/**
 * A section the scroll-spy follows: a `<section>` carrying its id and
 * `data-docs-section`, registered while mounted. `sectionKey` sets
 * `data-section-key` (a page in continuous reference mode).
 */
export function DocsScrollSection({
  id,
  title,
  depth,
  canonicalHref,
  examples,
  sectionKey,
  className,
  labelledBy,
  children,
}: DocsScrollSectionMeta & {
  sectionKey?: string
  className?: string
  labelledBy?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLElement>(null)
  const { register, unregister } = useDocsScroll()

  // Register and sync metadata without unregistering/unobserving the DOM node.
  useEffect(() => {
    if (!ref.current) return
    register({ id, title, depth, canonicalHref, examples }, ref.current)
  }, [register, id, title, depth, canonicalHref, examples])

  // Unregister only when `id` changes or the section unmounts.
  useEffect(() => {
    const element = ref.current
    if (!element) return
    return () => unregister(id, element)
  }, [unregister, id])

  return (
    <section
      ref={ref}
      id={id}
      data-docs-section={id}
      data-section-key={sectionKey}
      aria-labelledby={labelledBy}
      className={className}
    >
      {children}
    </section>
  )
}

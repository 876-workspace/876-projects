'use client'

import * as React from 'react'

import { cn } from '../lib/utils'
import { rubberBand, settleSwipe } from './geometry'
import {
  createTabPagerStore,
  emptyTabPagerSnapshot,
  type TabPagerSnapshot,
  type TabPagerStore,
} from './pager-store'

const PagerContext = React.createContext<TabPagerStore | null>(null)

/**
 * Ties an `IconTabBar` to the `TabPager` under it: wrap the part of the page
 * that holds both. Outside a scope each works on its own.
 */
export function TabPagerScope({ children }: { children: React.ReactNode }) {
  const tabList = React.useId()
  const panel = React.useId()
  const [store] = React.useState(() => createTabPagerStore({ tabList, panel }))
  return <PagerContext.Provider value={store}>{children}</PagerContext.Provider>
}

export function useTabPagerStore() {
  return React.useContext(PagerContext)
}

const noopSubscribe = () => () => {}

export function useTabPagerSnapshot(
  store: TabPagerStore | null
): TabPagerSnapshot {
  return React.useSyncExternalStore(
    store ? store.subscribe : noopSubscribe,
    store ? store.getSnapshot : emptyTabPagerSnapshot,
    emptyTabPagerSnapshot
  )
}

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

function subscribeReducedMotion(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(REDUCED_MOTION)
  query.addEventListener?.('change', onChange)
  return () => query.removeEventListener?.('change', onChange)
}

function usePrefersReducedMotion() {
  return React.useSyncExternalStore(
    subscribeReducedMotion,
    () =>
      typeof window.matchMedia === 'function' &&
      window.matchMedia(REDUCED_MOTION).matches,
    () => false
  )
}

/** Pixels moved before a touch counts as a horizontal or vertical gesture. */
const SLOP = 8
/** Touches starting this close to a screen edge belong to the system back gesture. */
const EDGE = 24
/** Elements whose own gestures win over the pager swipe. */
const OWN_GESTURES =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="slider"], [data-slot="swipe-row"], [data-tab-swipe="off"]'

function ownsHorizontalGesture(target: EventTarget | null, root: Element) {
  for (
    let node = target instanceof Element ? target : null;
    node && node !== root;
    node = node.parentElement
  ) {
    if (node.matches(OWN_GESTURES)) return true
    const overflow = getComputedStyle(node).overflowX
    if (
      (overflow === 'auto' || overflow === 'scroll') &&
      node.scrollWidth > node.clientWidth + 1
    )
      return true
  }
  return false
}

function cssDuration(node: Element, name: string, fallback: number) {
  const raw = getComputedStyle(node).getPropertyValue(name).trim()
  if (!raw) return fallback
  const value = parseFloat(raw)
  if (!Number.isFinite(value)) return fallback
  return raw.endsWith('ms') ? value : value * 1000
}

function cssEasing(node: Element) {
  return (
    getComputedStyle(node).getPropertyValue('--tp-ease').trim() ||
    'cubic-bezier(0.16, 1, 0.3, 1)'
  )
}

/** Web Animations, where the platform has them (not in jsdom). */
function animate(
  node: Element,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions
): Animation | null {
  return typeof node.animate === 'function'
    ? node.animate(keyframes, options)
    : null
}

export type TabPagerProps = {
  children: React.ReactNode
  /** The current tab, or -1 when the page is not one of the tabs. */
  activeIndex: number
  /**
   * Changes whenever the shown page changes (a pathname, a tab key); a
   * change runs the enter animation.
   */
  routeKey: string
  /** Whether swiping is on, e.g. only on phones and on a tab's own page. */
  enabled: boolean
  /** Go to a tab after a swipe, the same way a tap on it would. */
  onNavigate: (index: number) => void
  /** Slide the panels; false cross-fades them (slow devices). Reduced motion always cross-fades. */
  slide?: boolean
  className?: string
}

/**
 * The content under an `IconTabBar` as a horizontal pager: swipe it to the
 * neighbouring tab, and a tab change slides the new panel in from the side
 * of the chosen tab while the old one leaves the other way. The app stays
 * the source of truth: a swipe only calls `onNavigate`, and the pager moves
 * once `activeIndex` and `routeKey` say the new tab is showing.
 *
 * Swipes leave vertical scrolling, touches at the screen edges (system back),
 * swipe rows, horizontal scrollers, form fields and `[data-tab-swipe="off"]`
 * alone.
 */
export function TabPager({
  children,
  activeIndex,
  routeKey,
  enabled: enabledProp,
  onNavigate,
  slide = true,
  className,
}: TabPagerProps) {
  const store = useTabPagerStore()
  const { keys } = useTabPagerSnapshot(store)
  const reducedMotion = usePrefersReducedMotion()

  const outer = React.useRef<HTMLDivElement>(null)
  const inner = React.useRef<HTMLDivElement>(null)
  const ghost = React.useRef<HTMLElement | null>(null)
  const leaving = React.useRef<Animation | null>(null)
  const swiped = React.useRef(false)
  const previous = React.useRef<{ key: string; index: number } | null>(null)

  const count = keys.length
  const enabled = enabledProp && store !== null && count > 1 && activeIndex >= 0
  const moving = slide && !reducedMotion

  // Live values for the native listeners, without re-binding them.
  const live = React.useRef({ count, activeIndex, enabled, moving, onNavigate })
  React.useLayoutEffect(() => {
    live.current = { count, activeIndex, enabled, moving, onNavigate }
  })

  // A tap or back/forward: keep a picture of the old panel to slide out once
  // the new one renders.
  React.useEffect(() => {
    if (!store) return
    const capture = () => {
      const node = inner.current
      if (!node || !live.current.enabled || !slide) return
      const clone = node.cloneNode(true) as HTMLElement
      clone.removeAttribute('id')
      clone.removeAttribute('role')
      clone.setAttribute('aria-hidden', 'true')
      clone.setAttribute('inert', '')
      clone.dataset.slot = 'tab-pager-ghost'
      clone.style.transform = ''
      ghost.current = clone
    }
    const stop = store.listenWillNavigate(capture)
    window.addEventListener('popstate', capture)
    return () => {
      stop()
      window.removeEventListener('popstate', capture)
    }
  }, [store, slide])

  // The page changed: slide (or fade) the new panel in.
  React.useLayoutEffect(() => {
    const before = previous.current
    previous.current = { key: routeKey, index: activeIndex }
    if (before?.key === routeKey) return
    store?.setPending(null)
    store?.setPosition(null)
    const node = inner.current
    const box = outer.current
    const oldGhost = ghost.current
    ghost.current = null
    const fromSwipe = swiped.current
    swiped.current = false
    leaving.current?.cancel()
    leaving.current = null
    if (!node || !box || !before) return
    if (before.index === -1 || activeIndex === -1) return
    if (before.index === activeIndex) return

    const direction = activeIndex > before.index ? 1 : -1
    const width = box.clientWidth
    const switchMs = cssDuration(node, '--tp-switch', 240)
    const fadeMs = cssDuration(node, '--tp-fade', 120)
    const easing = cssEasing(node)
    const sliding = live.current.moving && switchMs > 0

    if (sliding)
      animate(
        node,
        [
          { transform: `translate3d(${direction * width}px, 0, 0)` },
          { transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: switchMs, easing }
      )
    else
      animate(node, [{ opacity: 0 }, { opacity: 1 }], {
        duration: fadeMs,
        easing: 'ease-out',
      })

    if (oldGhost && !fromSwipe) {
      box.appendChild(oldGhost)
      const out = sliding
        ? animate(
            oldGhost,
            [
              { transform: 'translate3d(0, 0, 0)' },
              { transform: `translate3d(${-direction * width}px, 0, 0)` },
            ],
            { duration: switchMs, easing, fill: 'forwards' }
          )
        : animate(oldGhost, [{ opacity: 1 }, { opacity: 0 }], {
            duration: fadeMs,
            easing: 'ease-out',
            fill: 'forwards',
          })
      const remove = () => oldGhost.remove()
      if (out) {
        out.addEventListener('finish', remove)
        out.addEventListener('cancel', remove)
      } else remove()
    }
  }, [routeKey, activeIndex, store])

  // The swipe.
  React.useEffect(() => {
    const box = outer.current
    const node = inner.current
    if (!box || !node || !store) return

    type Gesture = {
      id: number
      x: number
      y: number
      axis: 'x' | null
      dx: number
      samples: { x: number; t: number }[]
    }
    let gesture: Gesture | null = null

    const translate = (dx: number) => {
      node.style.transform = dx === 0 ? '' : `translate3d(${dx}px, 0, 0)`
    }

    const visualOffset = (dx: number, width: number) => {
      const { activeIndex: at, count: total } = live.current
      const pastStart = at === 0 && dx > 0
      const pastEnd = at === total - 1 && dx < 0
      return pastStart || pastEnd ? rubberBand(dx, width) : dx
    }

    const onDown = (event: PointerEvent) => {
      if (!live.current.enabled || event.pointerType === 'mouse') return
      if (!event.isPrimary || leaving.current) return
      if (event.clientX < EDGE || event.clientX > window.innerWidth - EDGE)
        return
      if (ownsHorizontalGesture(event.target, box)) return
      gesture = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        axis: null,
        dx: 0,
        samples: [{ x: event.clientX, t: event.timeStamp }],
      }
    }

    const onMove = (event: PointerEvent) => {
      if (!gesture || event.pointerId !== gesture.id) return
      const dx = event.clientX - gesture.x
      const dy = event.clientY - gesture.y
      if (gesture.axis === null) {
        if (Math.abs(dx) > SLOP && Math.abs(dx) > Math.abs(dy) * 1.2) {
          gesture.axis = 'x'
          gesture.x = event.clientX
          box.setPointerCapture?.(event.pointerId)
          box.dataset.dragging = 'true'
        } else {
          if (Math.abs(dy) > SLOP) gesture = null
          return
        }
      }
      event.preventDefault()
      const moved = event.clientX - gesture.x
      gesture.dx = moved
      gesture.samples.push({ x: event.clientX, t: event.timeStamp })
      if (gesture.samples.length > 6) gesture.samples.shift()
      const width = box.clientWidth || 1
      const { activeIndex: at, count: total, moving } = live.current
      if (moving) translate(visualOffset(moved, width))
      store.setPosition(Math.min(Math.max(at - moved / width, 0), total - 1))
    }

    const finish = (event: PointerEvent, cancelled: boolean) => {
      if (!gesture || event.pointerId !== gesture.id) return
      const current = gesture
      gesture = null
      if (current.axis !== 'x') return
      delete box.dataset.dragging
      suppressNextClick()

      const width = box.clientWidth || 1
      const { activeIndex: at, count: total, moving } = live.current
      const first = current.samples[0]!
      const last = current.samples[current.samples.length - 1]!
      const velocity = (last.x - first.x) / Math.max(last.t - first.t, 1)
      const target = cancelled
        ? at
        : settleSwipe({
            index: at,
            count: total,
            dx: current.dx,
            velocity,
            width,
          })
      const from = visualOffset(current.dx, width)
      const switchMs = cssDuration(node, '--tp-switch', 240)
      const easing = cssEasing(node)
      translate(0)
      store.setPosition(null)

      if (target === at) {
        if (moving && from !== 0)
          animate(
            node,
            [
              { transform: `translate3d(${from}px, 0, 0)` },
              { transform: 'translate3d(0, 0, 0)' },
            ],
            { duration: switchMs, easing }
          )
        return
      }

      const direction = target > at ? 1 : -1
      store.setPending(target)
      swiped.current = moving
      if (moving) {
        const remaining = Math.max(width - Math.abs(from), 0)
        const speed = Math.max(Math.abs(velocity), 0.0001)
        const duration = Math.min(switchMs, Math.max(remaining / speed, 120))
        const out = animate(
          node,
          [
            { transform: `translate3d(${from}px, 0, 0)` },
            { transform: `translate3d(${-direction * width}px, 0, 0)` },
          ],
          { duration, easing, fill: 'forwards' }
        )
        leaving.current = out
        // If the page never changes, put the panel back.
        window.setTimeout(() => {
          if (!out || leaving.current !== out) return
          out.cancel()
          leaving.current = null
          swiped.current = false
          store.setPending(null)
        }, 4000)
      }
      live.current.onNavigate(target)
    }

    const onUp = (event: PointerEvent) => finish(event, false)
    const onCancel = (event: PointerEvent) => finish(event, true)

    box.addEventListener('pointerdown', onDown, { passive: true })
    box.addEventListener('pointermove', onMove)
    box.addEventListener('pointerup', onUp)
    box.addEventListener('pointercancel', onCancel)
    return () => {
      box.removeEventListener('pointerdown', onDown)
      box.removeEventListener('pointermove', onMove)
      box.removeEventListener('pointerup', onUp)
      box.removeEventListener('pointercancel', onCancel)
    }
  }, [store])

  return (
    <div
      ref={outer}
      data-slot="tab-pager"
      data-swipe={enabled ? 'true' : undefined}
      className={cn(className)}
    >
      <div
        ref={inner}
        data-slot="tab-pager-panel"
        {...(enabled && store
          ? {
              id: store.ids.panel,
              role: 'tabpanel',
              'aria-labelledby': `${store.ids.tabList}-${activeIndex}`,
            }
          : {})}
      >
        {children}
      </div>
    </div>
  )
}

/** A drag ends with a click on whatever is under the finger; swallow it. */
function suppressNextClick() {
  const swallow = (event: MouseEvent) => {
    event.preventDefault()
    event.stopPropagation()
  }
  window.addEventListener('click', swallow, { capture: true, once: true })
  window.setTimeout(
    () => window.removeEventListener('click', swallow, { capture: true }),
    400
  )
}

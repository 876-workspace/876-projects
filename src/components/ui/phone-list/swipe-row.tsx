'use client'

import * as React from 'react'
import Link from 'next/link'

import type { IconComponent } from '../icons'
import { cn } from '../lib/utils'

/** One button revealed behind a swiped row. */
export type SwipeAction = {
  label: string
  icon?: IconComponent
  tone?: 'default' | 'primary' | 'destructive'
  href?: string
  onSelect?: () => void
}

/** Pixels of horizontal travel before a row starts to move (D08). */
export const SWIPE_START_DISTANCE = 12
/** Horizontal travel must beat vertical travel by this factor (D08). */
export const SWIPE_DIRECTION_RATIO = 1.5
/** Share of the actions' width past which a released row snaps open (D08). */
export const SWIPE_SNAP_RATIO = 0.4
export const SWIPE_ACTION_WIDTH = 80

type SwipeGroup = {
  openId: string | null
  setOpenId: (id: string | null) => void
}

const SwipeGroupContext = React.createContext<SwipeGroup | null>(null)

/** Keeps at most one swiped row open among the rows inside it. */
export function SwipeRowGroup({ children }: { children: React.ReactNode }) {
  const [openId, setOpenId] = React.useState<string | null>(null)
  const value = React.useMemo(() => ({ openId, setOpenId }), [openId])
  return (
    <SwipeGroupContext.Provider value={value}>
      {children}
    </SwipeGroupContext.Provider>
  )
}

const reducedMotionQuery = '(prefers-reduced-motion: reduce)'

function subscribeToMotion(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => undefined
  const query = window.matchMedia(reducedMotionQuery)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function usePrefersReducedMotion() {
  return React.useSyncExternalStore(
    subscribeToMotion,
    () =>
      typeof window.matchMedia === 'function' &&
      window.matchMedia(reducedMotionQuery).matches,
    () => false
  )
}

const TONE_CLASS: Record<NonNullable<SwipeAction['tone']>, string> = {
  default: 'bg-muted text-foreground',
  primary: 'bg-primary text-primary-foreground',
  destructive: 'bg-destructive text-white',
}

type Gesture = {
  pointerId: number
  x: number
  y: number
  base: number
  dragging: boolean
}

/**
 * A phone row that slides left to reveal up to two actions (D08). The row
 * starts to move after 12px of horizontal travel that beats the vertical
 * travel by 1.5×, so scrolling the list never drags a row. Released past 40%
 * of the actions' width it snaps open; otherwise it closes. Inside a
 * `SwipeRowGroup`, opening one row closes the others, and a tap anywhere else
 * or a scroll closes it. With reduced motion the row moves without animation.
 */
export function SwipeRow({
  actions,
  children,
  className,
}: {
  actions: SwipeAction[]
  children: React.ReactNode
  className?: string
}) {
  const id = React.useId()
  const group = React.useContext(SwipeGroupContext)
  const [localOpen, setLocalOpen] = React.useState(false)
  const open = group ? group.openId === id : localOpen
  const setOpen = React.useCallback(
    (next: boolean) => {
      if (group) group.setOpenId(next ? id : null)
      else setLocalOpen(next)
    },
    [group, id]
  )
  const shown = actions.slice(0, 2)
  const width = shown.length * SWIPE_ACTION_WIDTH
  const [drag, setDrag] = React.useState<number | null>(null)
  const gesture = React.useRef<Gesture | null>(null)
  const swallowClick = React.useRef(false)
  const root = React.useRef<HTMLDivElement>(null)
  const reducedMotion = usePrefersReducedMotion()
  const offset = drag ?? (open ? -width : 0)

  React.useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (root.current?.contains(event.target as Node)) return
      setOpen(false)
    }
    const closeOnScroll = () => setOpen(false)
    document.addEventListener('pointerdown', closeOutside)
    window.addEventListener('scroll', closeOnScroll, {
      capture: true,
      passive: true,
    })
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      window.removeEventListener('scroll', closeOnScroll, { capture: true })
    }
  }, [open, setOpen])

  const onPointerDown = (event: React.PointerEvent) => {
    if (!width || (event.pointerType === 'mouse' && event.button !== 0)) return
    gesture.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      base: open ? -width : 0,
      dragging: false,
    }
  }

  const onPointerMove = (event: React.PointerEvent) => {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return
    const dx = event.clientX - current.x
    const dy = event.clientY - current.y
    if (!current.dragging) {
      if (Math.abs(dy) > SWIPE_START_DISTANCE && Math.abs(dy) >= Math.abs(dx)) {
        gesture.current = null
        return
      }
      if (
        Math.abs(dx) <= SWIPE_START_DISTANCE ||
        Math.abs(dx) <= SWIPE_DIRECTION_RATIO * Math.abs(dy)
      )
        return
      current.dragging = true
      // Claim the row now so any other open row closes as this one moves.
      if (group && group.openId !== id) group.setOpenId(id)
      ;(event.currentTarget as Element).setPointerCapture?.(event.pointerId)
    }
    setDrag(Math.max(-width, Math.min(0, current.base + dx)))
  }

  const onPointerEnd = (event: React.PointerEvent) => {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return
    gesture.current = null
    if (current.dragging) {
      swallowClick.current = true
      const moved = Math.max(
        -width,
        Math.min(0, current.base + event.clientX - current.x)
      )
      setOpen(-moved > width * SWIPE_SNAP_RATIO)
      setDrag(null)
      return
    }
    if (open) {
      // A tap on an open row closes it instead of opening the record.
      swallowClick.current = true
      setOpen(false)
    }
  }

  const onPointerCancel = () => {
    gesture.current = null
    setDrag(null)
  }

  const onClickCapture = (event: React.MouseEvent) => {
    if (!swallowClick.current) return
    swallowClick.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  return (
    <div
      ref={root}
      data-slot="swipe-row"
      data-state={open ? 'open' : 'closed'}
      className={cn('relative overflow-hidden', className)}
    >
      {shown.length ? (
        <div
          data-slot="swipe-row-actions"
          aria-hidden={open ? undefined : true}
          className="absolute inset-y-0 right-0 flex"
          style={{ width }}
        >
          {shown.map((action) => {
            const Icon = action.icon
            const content = (
              <>
                {Icon ? <Icon aria-hidden className="size-5" /> : null}
                <span className="text-xs font-medium">{action.label}</span>
              </>
            )
            const classes = cn(
              'flex h-full w-20 flex-col items-center justify-center gap-1',
              TONE_CLASS[action.tone ?? 'default']
            )
            const tabIndex = open ? undefined : -1
            return action.href ? (
              <Link
                key={action.label}
                href={action.href}
                tabIndex={tabIndex}
                className={classes}
                onClick={() => setOpen(false)}
              >
                {content}
              </Link>
            ) : (
              <button
                key={action.label}
                type="button"
                tabIndex={tabIndex}
                className={classes}
                onClick={() => {
                  setOpen(false)
                  action.onSelect?.()
                }}
              >
                {content}
              </button>
            )
          })}
        </div>
      ) : null}
      <div
        data-slot="swipe-row-content"
        className={cn(
          'bg-876-canvas relative touch-pan-y',
          drag === null &&
            !reducedMotion &&
            'transition-transform duration-200 ease-out'
        )}
        style={offset ? { transform: `translateX(${offset}px)` } : undefined}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerCancel}
        onClickCapture={onClickCapture}
      >
        {children}
      </div>
    </div>
  )
}

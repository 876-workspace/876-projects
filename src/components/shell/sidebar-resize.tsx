'use client'

import { useCallback, useRef, useState, useSyncExternalStore } from 'react'

export const SIDEBAR_WIDTH_KEY = 'projects.sidebar.width'
export const SIDEBAR_MIN_WIDTH = 200
export const SIDEBAR_MAX_WIDTH = 400
const KEYBOARD_STEP = 16

export function clampSidebarWidth(width: number): number {
  return Math.round(
    Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, width))
  )
}

function readStoredWidth(): number | null {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_WIDTH_KEY)
    const value = raw === null ? Number.NaN : Number(raw)
    return Number.isFinite(value) ? clampSidebarWidth(value) : null
  } catch {
    return null
  }
}

function storeWidth(width: number | null) {
  try {
    if (width === null) window.localStorage.removeItem(SIDEBAR_WIDTH_KEY)
    else window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(width))
  } catch {
    // Storage can be unavailable; the width then lasts for this page only.
  }
}

// Same-tab writes notify through this set; other tabs through `storage`.
const listeners = new Set<() => void>()

function subscribeWidth(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

/**
 * The width the person dragged the sidebar to; null keeps the theme default.
 * Read from storage after hydration, so the server and first client render
 * agree.
 */
export function useSidebarWidth() {
  const width = useSyncExternalStore(
    subscribeWidth,
    readStoredWidth,
    () => null
  )
  const [resizing, setResizing] = useState(false)

  const setWidth = useCallback((next: number | null) => {
    storeWidth(next === null ? null : clampSidebarWidth(next))
    for (const listener of listeners) listener()
  }, [])

  return { width, setWidth, resizing, setResizing }
}

type HandleProps = {
  width: number | null
  setWidth: (width: number | null) => void
  setResizing: (resizing: boolean) => void
  /** The sidebar element, measured when no width has been stored yet. */
  sidebarRef: React.RefObject<HTMLElement | null>
}

/** A drag handle on the sidebar's right edge. Double-click resets the width. */
export function SidebarResizeHandle({
  width,
  setWidth,
  setResizing,
  sidebarRef,
}: HandleProps) {
  const start = useRef<{ x: number; width: number } | null>(null)
  const current = () =>
    width ?? sidebarRef.current?.getBoundingClientRect().width ?? 240

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuemin={SIDEBAR_MIN_WIDTH}
      aria-valuemax={SIDEBAR_MAX_WIDTH}
      aria-valuenow={width === null ? undefined : Math.round(width)}
      tabIndex={0}
      data-slot="sidebar-resize"
      className="ds-sidebar-resize"
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        start.current = { x: event.clientX, width: current() }
        setResizing(true)
      }}
      onPointerMove={(event) => {
        if (!start.current) return
        setWidth(start.current.width + event.clientX - start.current.x)
      }}
      onPointerUp={(event) => {
        if (!start.current) return
        start.current = null
        event.currentTarget.releasePointerCapture(event.pointerId)
        setResizing(false)
      }}
      onPointerCancel={() => {
        start.current = null
        setResizing(false)
      }}
      onDoubleClick={() => setWidth(null)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') setWidth(current() - KEYBOARD_STEP)
        else if (event.key === 'ArrowRight') setWidth(current() + KEYBOARD_STEP)
        else if (event.key === 'Home') setWidth(SIDEBAR_MIN_WIDTH)
        else if (event.key === 'End') setWidth(SIDEBAR_MAX_WIDTH)
        else return
        event.preventDefault()
      }}
    />
  )
}

'use client'

import { useCallback, useEffect, useRef } from 'react'

const MOVE_TOLERANCE = 8

/**
 * Long press for touch rows: fires after `delay` ms unless the pointer moves
 * more than 8px or lifts. The click that ends a long press is swallowed so the
 * row's own tap action does not also run.
 */
export function useLongPress(
  onLongPress: (() => void) | undefined,
  delay = 500
) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const fired = useRef(false)

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    start.current = null
  }, [])

  useEffect(() => clear, [clear])

  if (!onLongPress) return {}

  return {
    onPointerDown: (event: React.PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return
      fired.current = false
      start.current = { x: event.clientX, y: event.clientY }
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        fired.current = true
        timer.current = null
        onLongPress()
      }, delay)
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (!start.current) return
      if (
        Math.abs(event.clientX - start.current.x) > MOVE_TOLERANCE ||
        Math.abs(event.clientY - start.current.y) > MOVE_TOLERANCE
      )
        clear()
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onContextMenu: (event: React.MouseEvent) => {
      // Touch browsers open the system menu on long press.
      if (fired.current || timer.current) event.preventDefault()
    },
    onClickCapture: (event: React.MouseEvent) => {
      if (!fired.current) return
      fired.current = false
      event.preventDefault()
      event.stopPropagation()
    },
  }
}

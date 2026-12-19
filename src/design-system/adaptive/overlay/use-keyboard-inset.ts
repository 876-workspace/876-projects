'use client'

import { useEffect } from 'react'

export const KEYBOARD_INSET_VAR = '--console-keyboard-inset'

type ViewportBox = { height: number; offsetTop: number }

/** How much of the layout viewport the software keyboard covers, in px. */
export function keyboardInset(viewport: ViewportBox, innerHeight: number) {
  return Math.max(
    0,
    Math.round(innerHeight - viewport.height - viewport.offsetTop)
  )
}

/**
 * O3: while `active`, keeps `--console-keyboard-inset` on <html> equal to the
 * keyboard's height, from `visualViewport` (iOS Safari does not resize the
 * layout viewport; Chromium does, through `interactive-widget`).
 */
export function useKeyboardInset(active: boolean) {
  useEffect(() => {
    if (!active) return
    const viewport = window.visualViewport
    if (!viewport) return
    const root = document.documentElement
    const update = () =>
      root.style.setProperty(
        KEYBOARD_INSET_VAR,
        `${keyboardInset(viewport, window.innerHeight)}px`
      )
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      root.style.removeProperty(KEYBOARD_INSET_VAR)
    }
  }, [active])
}

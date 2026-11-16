'use client'

import { useEffect, useRef } from 'react'

/**
 * Scrolls the menu's selected item into view once, on load, so a reader who
 * opens a page deep in a long reference sees where they are (D06). Rendered
 * inside the menu; the shell mounts the menu twice (narrow and wide), so it
 * finds its own menu rather than an id.
 */
export function DocsMenuActiveScroll() {
  const marker = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const menu = marker.current?.closest('nav')
    if (!menu || menu.getClientRects().length === 0) return
    menu
      .querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [])
  return <span ref={marker} hidden />
}

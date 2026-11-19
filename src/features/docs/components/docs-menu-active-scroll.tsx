'use client'

import { useEffect, useRef } from 'react'

/**
 * Scrolls the menu's selected item into view on load and whenever the active
 * section changes in continuous reference mode (D06, spec §5.1). Rendered
 * inside the menu; the shell mounts the menu twice (narrow and wide), so it
 * finds its own menu rather than an id.
 */
export function DocsMenuActiveScroll({
  activeKey,
}: {
  activeKey?: string | null
}) {
  const marker = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const menu = marker.current?.closest('nav')
    if (!menu || menu.getClientRects().length === 0) return
    menu
      .querySelector<HTMLElement>('[aria-current="page"]')
      ?.scrollIntoView?.({ block: 'nearest' })
  }, [activeKey])
  return <span ref={marker} hidden />
}

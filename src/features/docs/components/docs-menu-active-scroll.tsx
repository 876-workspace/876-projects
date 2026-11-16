'use client'

import { useEffect } from 'react'

/**
 * Scrolls the menu's selected item into view once, on load, so a reader who
 * opens a page deep in a long reference sees where they are (D06).
 */
export function DocsMenuActiveScroll({ navId }: { navId: string }) {
  useEffect(() => {
    const active = document
      .getElementById(navId)
      ?.querySelector<HTMLElement>('[aria-current="page"]')
    active?.scrollIntoView?.({ block: 'nearest' })
  }, [navId])
  return null
}

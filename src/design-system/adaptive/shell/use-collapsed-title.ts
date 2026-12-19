'use client'

import * as React from 'react'

export type CollapsedTitle = {
  /** The page's large title, once it is in the document. */
  heading: HTMLElement | null
  /** Its text, for the title capsule. */
  text: string | null
  /** True once the large title has scrolled under the top bar. */
  collapsed: boolean
}

const NONE: CollapsedTitle = { heading: null, text: null, collapsed: false }

/** The page column the large title lives in. */
function pageColumn(): ParentNode | null {
  return (
    document.querySelector('[data-slot="app-shell-main"]') ??
    document.querySelector('main')
  )
}

/**
 * Watches the page's large title against the viewport (D07: the document
 * scrolls on compact, so the observer's root is the viewport, not `<main>`).
 * The title is the first visible `<h1>` in the page column; pages stream in,
 * so it waits for one. A heading marked `data-phone-collapse="off"` (Home)
 * never collapses. `bar` is the top bar, whose bottom edge the title must
 * pass under.
 */
export function useCollapsedTitle(
  enabled: boolean,
  bar: React.RefObject<HTMLElement | null>,
  /** Changes when the page changes, such as the pathname. */
  page: unknown
): CollapsedTitle {
  const [state, setState] = React.useState<CollapsedTitle>(NONE)

  React.useEffect(() => {
    if (!enabled) return
    const column = pageColumn()
    if (!column || typeof IntersectionObserver === 'undefined') return

    let intersection: IntersectionObserver | null = null
    let watched: HTMLElement | null = null

    const attach = () => {
      const heading =
        Array.from(column.querySelectorAll<HTMLElement>('h1')).find(
          (candidate) => candidate.getClientRects().length > 0
        ) ?? null
      if (heading === watched) return
      intersection?.disconnect()
      watched = heading
      if (!heading) {
        setState(NONE)
        return
      }
      const text = (heading.textContent ?? '').trim() || null
      setState({ heading, text, collapsed: false })
      if (heading.dataset.phoneCollapse === 'off') return

      const barBottom = Math.max(
        0,
        Math.round(bar.current?.getBoundingClientRect().bottom ?? 0)
      )
      intersection = new IntersectionObserver(
        ([entry]) => {
          if (!entry) return
          const collapsed =
            !entry.isIntersecting && entry.boundingClientRect.top < barBottom
          setState((current) =>
            current.heading === heading && current.collapsed === collapsed
              ? current
              : { heading, text, collapsed }
          )
        },
        { root: null, rootMargin: `-${barBottom}px 0px 0px 0px`, threshold: 0 }
      )
      intersection.observe(heading)
    }

    attach()
    const mutations = new MutationObserver(attach)
    mutations.observe(column, { childList: true, subtree: true })
    return () => {
      mutations.disconnect()
      intersection?.disconnect()
      setState(NONE)
    }
  }, [enabled, bar, page])

  return enabled ? state : NONE
}

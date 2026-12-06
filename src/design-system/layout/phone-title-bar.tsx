'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

/**
 * The phone's collapsed title (D05): when the page's large `<h1>` scrolls up
 * out of view, a translucent bar fades in at the top with the page name small
 * and centred, between the back button and the actions capsule. Phone only.
 *
 * It watches the first visible `<h1>` in the page column. Pages stream in, so when the
 * heading is not there yet it waits for it. A heading marked
 * `data-phone-collapse="off"` (Home) keeps a plain large title that scrolls
 * away, and the bar stays hidden.
 */
export function PhoneTitleBar() {
  const pathname = usePathname()
  const [title, setTitle] = useState<string | null>(null)

  useEffect(() => {
    const main = document.querySelector<HTMLElement>('[data-console-main]')
    if (!main || typeof IntersectionObserver === 'undefined') return

    let intersection: IntersectionObserver | null = null
    let watched: HTMLElement | null = null

    const attach = () => {
      // The first heading actually drawn: a record keeps a desktop title
      // hidden on a phone beside its phone hero.
      const heading =
        Array.from(main.querySelectorAll<HTMLElement>('h1')).find(
          (candidate) => candidate.getClientRects().length > 0
        ) ?? null
      if (heading === watched) return
      intersection?.disconnect()
      watched = heading
      setTitle(null)
      if (!heading || heading.dataset.phoneCollapse === 'off') return

      // The bar covers the top safe area plus the 56px top row; the title has
      // collapsed once its bottom edge passes under the bar. On phone the
      // document scrolls (root: null); when main itself is a scroll container,
      // observe against main.
      const overflowY = window.getComputedStyle(main).overflowY
      const scrollRoot =
        overflowY === 'auto' || overflowY === 'scroll' ? main : null

      intersection = new IntersectionObserver(
        ([entry]) => {
          if (!entry) return
          const hidden =
            !entry.isIntersecting && entry.boundingClientRect.top < 72
          setTitle(hidden ? (heading.textContent ?? '').trim() || null : null)
        },
        { root: scrollRoot, rootMargin: '-56px 0px 0px 0px', threshold: 0 }
      )
      intersection.observe(heading)
    }

    attach()
    const mutations = new MutationObserver(attach)
    mutations.observe(main, { childList: true, subtree: true })

    return () => {
      mutations.disconnect()
      intersection?.disconnect()
    }
  }, [pathname])

  return (
    <div
      aria-hidden="true"
      data-slot="phone-title-bar"
      data-console-ds=""
      data-visible={title ? 'true' : 'false'}
      className="ds-titlebar md:hidden"
    >
      <span className="ds-titlebar-text">{title}</span>
    </div>
  )
}

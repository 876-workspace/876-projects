'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

/**
 * The phone's collapsed title bar (Console D05): when the page's bold large
 * `<h1>` scrolls out of view, a translucent top bar fades in with the page
 * name small and centred between the round back button and any actions capsule.
 *
 * Watches the first visible `<h1>` in `.projects-main` (falling back to the
 * document body when rendered standalone). Home (`/`) and headings marked
 * `data-phone-collapse="off"` keep a plain large title that scrolls away.
 */
export function PhoneTitleBar() {
  const pathname = usePathname()
  const [title, setTitle] = useState<string | null>(null)

  useEffect(() => {
    const main =
      document.querySelector<HTMLElement>('.projects-main') ?? document.body
    if (!main || typeof IntersectionObserver === 'undefined') return

    let intersection: IntersectionObserver | null = null
    let watched: HTMLElement | null = null
    let frameId: number | null = null

    const attach = () => {
      const heading =
        Array.from(main.querySelectorAll<HTMLElement>('h1')).find(
          (candidate) => candidate.getClientRects().length > 0
        ) ?? null
      if (heading === watched) return
      intersection?.disconnect()
      watched = heading
      setTitle(null)
      if (!heading) return
      if (heading.dataset.phoneCollapse === 'off') return
      if (pathname === '/' && heading.dataset.phoneCollapse !== 'on') return

      const overflowY =
        main !== document.body ? window.getComputedStyle(main).overflowY : ''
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

    const scheduleAttach = () => {
      if (frameId !== null) return
      frameId = window.requestAnimationFrame(() => {
        frameId = null
        attach()
      })
    }

    attach()
    const mutations = new MutationObserver(scheduleAttach)
    mutations.observe(main, { childList: true, subtree: true })

    return () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId)
        frameId = null
      }
      mutations.disconnect()
      intersection?.disconnect()
    }
  }, [pathname])

  return (
    <div
      aria-hidden="true"
      data-slot="phone-title-bar"
      data-visible={title ? 'true' : 'false'}
      className="projects-phone-titlebar sm:hidden"
    >
      <span className="projects-phone-titlebar-text">{title}</span>
    </div>
  )
}

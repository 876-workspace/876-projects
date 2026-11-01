'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

export type ProjectsTab = {
  label: ReactNode
  href: string
  exact?: boolean
  /** Listed under a "More" disclosure instead of the main rail. */
  overflow?: boolean
}

export function isProjectsTabActive(
  tab: ProjectsTab,
  pathname: string
): boolean {
  return tab.exact
    ? pathname === tab.href
    : pathname === tab.href || pathname.startsWith(`${tab.href}/`)
}

/**
 * Record tabs: quiet underline tabs on a hairline. View switches use
 * ProjectsSegmentedControl instead; record sections are navigation, not a
 * mode, so they stay light. Scrolls horizontally on narrow screens, nudges
 * the active tab into view on navigation, and fades the track edges while
 * overflow exists.
 */
export function ProjectsTabStrip({ tabs }: { tabs: ProjectsTab[] }) {
  const pathname = usePathname()
  const moreId = useId()
  const [moreOpen, setMoreOpen] = useState(false)
  const mainTabs = tabs.filter((tab) => !tab.overflow)
  const moreTabs = tabs.filter((tab) => tab.overflow)
  const moreActive = moreTabs.some((tab) => isProjectsTabActive(tab, pathname))
  const activeRef = useRef<HTMLAnchorElement | null>(null)
  const trackRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    activeRef.current?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    })
  }, [pathname])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return
    const update = () => {
      const max = track.scrollWidth - track.clientWidth
      track.dataset.fadeLeft = String(track.scrollLeft > 1)
      track.dataset.fadeRight = String(track.scrollLeft < max - 1)
    }
    update()
    track.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      track.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [tabs.length, pathname])

  return (
    <nav
      aria-label="Detail sections"
      className={`projects-tab-rail${moreTabs.length > 0 ? ' flex items-stretch' : ''}`}
    >
      <div
        ref={trackRef}
        className={`projects-tab-track${moreTabs.length > 0 ? ' min-w-0 flex-1' : ''}`}
      >
        {mainTabs.map((tab) => {
          const active = isProjectsTabActive(tab, pathname)
          return (
            <Link
              key={tab.href}
              href={tab.href}
              ref={active ? activeRef : undefined}
              aria-current={active ? 'page' : undefined}
              className="projects-tab focus-visible:outline-info focus-visible:outline-2"
            >
              {tab.label}
            </Link>
          )
        })}
      </div>
      {moreTabs.length > 0 ? (
        <div className="relative shrink-0">
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls={moreId}
            onClick={() => setMoreOpen((open) => !open)}
            className="projects-tab focus-visible:outline-info min-h-11 focus-visible:outline-2 md:min-h-0"
            data-active={moreActive || undefined}
          >
            More
          </button>
          {moreOpen ? (
            <ul
              id={moreId}
              className="border-line bg-surface absolute right-0 z-20 mt-1 min-w-44 rounded-lg border p-1 shadow-lg"
            >
              {moreTabs.map((tab) => {
                const active = isProjectsTabActive(tab, pathname)
                return (
                  <li key={tab.href}>
                    <Link
                      href={tab.href}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setMoreOpen(false)}
                      className="text-small hover:bg-fg/[0.05] focus-visible:outline-info flex min-h-11 items-center rounded-md px-3 focus-visible:outline-2 aria-[current=page]:font-medium"
                    >
                      {tab.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          ) : null}
        </div>
      ) : null}
    </nav>
  )
}

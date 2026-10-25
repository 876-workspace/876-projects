'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, type ReactNode } from 'react'

export type ProjectsTab = {
  label: ReactNode
  href: string
  exact?: boolean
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
    <nav aria-label="Detail sections" className="projects-tab-rail">
      <div ref={trackRef} className="projects-tab-track">
        {tabs.map((tab) => {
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
    </nav>
  )
}

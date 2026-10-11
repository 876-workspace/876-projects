'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, type ReactNode } from 'react'
import { cn } from '@876/core/utils'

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
 * Quiet record tab strip: muted labels, dark semibold active with a small
 * underline. Scrolls horizontally on narrow screens and nudges the active
 * tab into view on navigation.
 */
export function ProjectsTabStrip({ tabs }: { tabs: ProjectsTab[] }) {
  const pathname = usePathname()
  const activeRef = useRef<HTMLAnchorElement | null>(null)

  useEffect(() => {
    activeRef.current?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    })
  }, [pathname])

  return (
    <nav
      aria-label="Detail sections"
      className="projects-no-scrollbar border-line -mb-px flex max-w-full min-w-0 gap-1 overflow-x-auto overscroll-x-contain border-b"
    >
      {tabs.map((tab) => {
        const active = isProjectsTabActive(tab, pathname)
        return (
          <Link
            key={tab.href}
            href={tab.href}
            ref={active ? activeRef : undefined}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'focus-visible:outline-info -mb-px inline-flex shrink-0 items-center border-b-2 px-2 py-2.5 text-[12.5px] whitespace-nowrap transition-colors first:pl-0 focus-visible:outline-2 focus-visible:outline-offset-1',
              active
                ? 'border-fg text-fg font-semibold'
                : 'text-fg-muted hover:text-fg border-transparent font-medium'
            )}
          >
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}

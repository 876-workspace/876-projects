'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'
import { cn } from '../../lib/utils.js'

import { isActiveProjectsPath } from '@/design-system/layout/nav-path'
import { NavIcon } from './nav-icons.js'

// iOS tab bars hold at most five tabs; the fifth is always "More".
const MAX_PRIMARY_TABS = 4

/**
 * The phone navigation: a bottom tab bar in the thumb zone instead of a
 * hamburger drawer. Overflow destinations live behind the "More" tab.
 */
export function TabBar({
  navigation,
  more,
}: {
  navigation: NavGroupDefinition[]
  more: ReactNode
}) {
  const pathname = usePathname()
  const tabs = navigation
    .flatMap((group) => group.entries)
    .slice(0, MAX_PRIMARY_TABS)

  return (
    <nav
      aria-label="Tabs"
      className="pointer-events-none fixed inset-x-0 bottom-[var(--projects-mobile-tabbar-bottom)] z-30 px-[var(--projects-mobile-tabbar-inline-inset)] sm:hidden"
    >
      <div className="tab-bar pointer-events-auto mx-auto flex min-h-[var(--projects-mobile-tabbar-height)] items-stretch rounded-[var(--projects-mobile-tabbar-radius)] border p-1 backdrop-blur-2xl backdrop-saturate-150">
        {tabs.map((tab) => {
          const active = isActiveProjectsPath(pathname, tab.href)

          return (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex h-13 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[1.35rem] text-[0.625rem] font-medium transition-[background-color,color,transform] focus-visible:outline-hidden active:scale-[0.98]',
                active
                  ? 'bg-foreground/[0.07] text-foreground dark:bg-white/10'
                  : 'text-fg-muted active:text-fg'
              )}
            >
              <NavIcon icon={tab.icon} className="size-6" />
              <span className="max-w-full truncate">{tab.title}</span>
            </Link>
          )
        })}
        {more}
      </div>
    </nav>
  )
}

'use client'

import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

import { cn } from '@/lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'

export type RouteTabItem = {
  label: React.ReactNode
  href: string
  /** When true, only matches on an exact pathname (used for the index tab). */
  exact?: boolean
  /**
   * Hidden by default: the tab renders only while its route is active, so a
   * page can link into it without it showing in the strip otherwise.
   */
  hideUnlessActive?: boolean
  /**
   * Pathname prefixes that suppress the startsWith match. Useful when a
   * sibling tab's route is nested under this tab's href.
   */
  excludePrefixes?: string[]
  /** Listed under a "More" menu instead of the main strip. */
  overflow?: boolean
}

/**
 * Whether a route tab matches the current pathname.
 *
 * Exported so every tab presentation — the page-level strip and the
 * `DetailCardRouteTabs` strip inside a record card — resolves "active" the
 * same way.
 */
export function isRouteTabActive(tab: RouteTabItem, pathname: string): boolean {
  const excluded =
    tab.excludePrefixes?.some((prefix) => pathname.startsWith(prefix)) ?? false
  if (excluded) return false

  return tab.exact
    ? pathname === tab.href
    : pathname === tab.href || pathname.startsWith(`${tab.href}/`)
}

export interface RouteTabsProps extends React.HTMLAttributes<HTMLElement> {
  tabs: RouteTabItem[]
  /**
   * `line` is the underline strip. `pill` renders the segmented look, a filled
   * track with a raised active segment.
   */
  variant?: 'line' | 'pill'
  /** The current tab's href, for tabs a pathname can't tell apart. */
  activeHref?: string
  /** The address a tab links to, when it carries more than its href. */
  linkHref?: (href: string) => string
}

export const RouteTabs = React.forwardRef<HTMLElement, RouteTabsProps>(
  (
    { tabs, variant = 'line', className, activeHref, linkHref, ...props },
    ref
  ) => {
    const pathname = usePathname()
    const isActiveTab = (tab: RouteTabItem) =>
      activeHref === undefined
        ? isRouteTabActive(tab, pathname)
        : tab.href === activeHref
    const activeRef = React.useRef<HTMLAnchorElement | null>(null)
    const mainTabs = tabs.filter((tab) => !tab.overflow)
    const overflowTabs = tabs.filter((tab) => tab.overflow)
    const overflowActive = overflowTabs.some(isActiveTab)

    // A scrolled rail opens at its left edge, so on a phone the tab you are
    // actually on can sit off-screen. Nudge it into view on navigation —
    // `nearest` so a tab already visible does not jump.
    React.useEffect(() => {
      activeRef.current?.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
      })
    }, [pathname, activeHref])

    return (
      <nav
        ref={ref}
        data-console-ds
        aria-label="Detail sections"
        className={cn(
          'flex items-stretch',
          variant === 'line'
            ? 'border-divider -mx-4 border-b px-4 sm:mx-0 sm:px-0'
            : 'ds-segmented w-fit',
          className
        )}
        {...props}
      >
        <div
          className={cn(
            // The rail scrolls on a phone, where eight tabs cannot fit. It
            // bleeds into the page gutter so a tab can scroll fully off the
            // edge, and it carries no scrollbar.
            'flex min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto overscroll-x-contain [&::-webkit-scrollbar]:hidden',
            // A tab cut by the edge fades out rather than stop mid-word. The
            // padding keeps the last tab clear of the fade once scrolled to.
            'max-md:scroll-pr-8 max-md:[mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] max-md:pr-8',
            variant === 'line' ? 'gap-6' : 'gap-0.5'
          )}
        >
          {mainTabs.map((tab) => {
            const isActive = isActiveTab(tab)

            if (tab.hideUnlessActive && !isActive) return null

            return (
              <Link
                key={tab.href}
                href={linkHref ? linkHref(tab.href) : tab.href}
                ref={isActive ? activeRef : undefined}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'text-body relative inline-flex items-center whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus)',
                  variant === 'line'
                    ? cn(
                        '-mb-px border-b-2 py-3',
                        isActive
                          ? 'border-action text-fg font-medium'
                          : 'text-fg-muted hover:text-fg border-transparent'
                      )
                    : 'ds-segment'
                )}
              >
                {tab.label}
              </Link>
            )
          })}
        </div>

        {overflowTabs.length > 0 ? (
          <div className="shrink-0 pl-4">
            <DropdownMenu>
              <DropdownMenuTrigger
                data-active={overflowActive || undefined}
                className={cn(
                  'text-body relative inline-flex min-h-11 items-center whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-(--console-focus) md:min-h-0',
                  variant === 'line'
                    ? cn(
                        '-mb-px border-b-2 py-3',
                        overflowActive
                          ? 'border-action text-fg font-medium'
                          : 'text-fg-muted hover:text-fg border-transparent'
                      )
                    : 'ds-segment'
                )}
              >
                More
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-44">
                {overflowTabs.map((tab) => {
                  const active = isActiveTab(tab)
                  return (
                    <DropdownMenuItem
                      key={tab.href}
                      render={
                        <Link
                          href={linkHref ? linkHref(tab.href) : tab.href}
                          aria-current={active ? 'page' : undefined}
                        />
                      }
                      className={active ? 'font-medium' : undefined}
                    >
                      {tab.label}
                    </DropdownMenuItem>
                  )
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </nav>
    )
  }
)
RouteTabs.displayName = 'RouteTabs'

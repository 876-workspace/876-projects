'use client'

import * as React from 'react'
import {
  RecordCollectionLink as Link,
  useRecordCollectionRouter,
} from '@/components/ui/views/record-collection-navigation'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import {
  EllipsisHorizontalIcon,
  type IconComponent,
} from '@/components/ui/icons'
import {
  IconTabBar,
  TabPager,
  useTabPagerSnapshot,
  useTabPagerStore,
  type IconTabBarItem,
} from '@/components/ui/tab-bar'

import {
  isRouteTabActive,
  RouteTabs,
  type RouteTabItem,
} from '@/design-system/data/route-tabs'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'

import { useIsCompact } from '../environment/use-size-class'
import { usePerfTier } from '../environment/use-environment'
import { RecordTabsFrame } from './record-tabs'

/** The key of the phone bar's More tab. */
const MORE = '#more'

export type RecordTabBarItem = Omit<RouteTabItem, 'label'> & {
  label: string
  /** A shorter label for the phone bar, when the full one cannot fit. */
  phoneLabel?: string
  /** The tab's icon; the phone bar shows it alone while inactive. */
  icon: IconComponent
}

/**
 * A record's tabs (CON-181). On compact: the shared icon tab bar
 * (`@876/ui/tab-bar`) with routing through Next links, stuck under the top
 * bar, and swiping the `RecordTabPager` under it when both sit in one
 * `TabPagerScope`. On medium and expanded: `regular`, by default the
 * labelled route tabs.
 */
export function RecordTabBar({
  tabs,
  label = 'Record sections',
  regular,
  className,
  activeHref,
  linkHref,
}: {
  tabs: readonly RecordTabBarItem[]
  label?: string
  /** What medium and expanded show; defaults to the labelled route tabs. */
  regular?: React.ReactNode
  className?: string
  /** The current tab's href, for tabs a pathname can't tell apart. */
  activeHref?: string
  /** The address a tab links to, when it carries more than its href. */
  linkHref?: (href: string) => string
}) {
  const compact = useIsCompact()
  const pathname = usePathname()
  if (!compact)
    return regular !== undefined ? (
      <>{regular}</>
    ) : (
      <RecordTabsFrame className={className}>
        <RouteTabs
          tabs={tabs.map(routeTabOf)}
          activeHref={activeHref}
          linkHref={linkHref}
        />
      </RecordTabsFrame>
    )

  const isActive = (tab: RecordTabBarItem) =>
    activeHref === undefined
      ? isRouteTabActive(tab, pathname)
      : tab.href === activeHref
  const shown = tabs.filter((tab) => !tab.hideUnlessActive || isActive(tab))
  const primary = shown.filter((tab) => !tab.overflow)
  const more = shown.filter((tab) => tab.overflow)
  const activeMore = more.find(isActive)
  const items: IconTabBarItem[] = primary.map((tab) => ({
    key: tab.href,
    label: tab.label,
    shortLabel: tab.phoneLabel,
    icon: tab.icon,
  }))
  if (more.length > 0)
    items.push({
      key: MORE,
      label: activeMore?.label ?? 'More',
      shortLabel: activeMore?.phoneLabel,
      icon: activeMore?.icon ?? EllipsisHorizontalIcon,
    })
  const hrefOf = (href: string) => (linkHref ? linkHref(href) : href)
  return (
    // The bar measures every label off screen; with many long ones that row
    // is wider than a phone and must not widen the page. `clip` makes no
    // scroll container, so the frame still sticks.
    <RecordTabsFrame className={cn('overflow-x-clip', className)}>
      <IconTabBar
        tabs={items}
        activeIndex={activeMore ? primary.length : primary.findIndex(isActive)}
        label={label}
        renderTab={(tab, props) =>
          tab.key === MORE ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<button type="button" {...props} />}
              />
              <DropdownMenuContent align="end" className="min-w-44">
                {more.map((item) => (
                  <DropdownMenuItem
                    key={item.href}
                    render={
                      <Link
                        href={hrefOf(item.href)}
                        aria-current={isActive(item) ? 'page' : undefined}
                      />
                    }
                  >
                    {item.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Link href={hrefOf(tab.key)} {...props} />
          )
        }
      />
    </RecordTabsFrame>
  )
}

/**
 * The record's content under a `RecordTabBar`: on compact a swipe goes to
 * the neighbouring tab by navigating as a tap would, so the URL stays the
 * source of truth. Swiping is on only on a tab's own route, not on pages
 * nested under it. The lite tier cross-fades instead of sliding.
 */
export function RecordTabPager({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  const { keys } = useTabPagerSnapshot(useTabPagerStore())
  const pathname = usePathname()
  const router = useRecordCollectionRouter()
  const compact = useIsCompact()
  const lite = usePerfTier() === 'lite'
  const index = tabIndexForPath(keys, pathname)

  return (
    <TabPager
      className={className}
      activeIndex={index}
      routeKey={pathname}
      enabled={compact && keys[index] === pathname}
      slide={!lite}
      onNavigate={(target) => {
        const href = keys[target]
        if (href) router.push(href)
      }}
    >
      {children}
    </TabPager>
  )
}

/** The tab whose href is the path or its longest prefix; -1 for none. */
export function tabIndexForPath(hrefs: readonly string[], pathname: string) {
  let best = -1
  for (const [i, href] of hrefs.entries()) {
    const matches = pathname === href || pathname.startsWith(`${href}/`)
    if (matches && (best === -1 || href.length > hrefs[best]!.length)) best = i
  }
  return best
}

function routeTabOf(tab: RecordTabBarItem): RouteTabItem {
  return {
    label: tab.label,
    href: tab.href,
    exact: tab.exact,
    hideUnlessActive: tab.hideUnlessActive,
    excludePrefixes: tab.excludePrefixes,
    overflow: tab.overflow,
  }
}

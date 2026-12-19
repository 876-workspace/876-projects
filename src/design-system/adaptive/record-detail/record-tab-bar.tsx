'use client'

import * as React from 'react'
import {
  RecordCollectionLink as Link,
  useRecordCollectionRouter,
} from '@/components/ui/views/record-collection-navigation'
import { usePathname } from 'next/navigation'
import type { IconComponent } from '@/components/ui/icons'
import {
  IconTabBar,
  TabPager,
  useTabPagerSnapshot,
  useTabPagerStore,
  type IconTabBarItem,
} from '@/components/ui/tab-bar'

import {
  isRouteTabActive,
  type RouteTabItem,
} from '@/design-system/data/route-tabs'

import { useIsCompact } from '../environment/use-size-class'
import { usePerfTier } from '../environment/use-environment'
import { RecordTabs, RecordTabsFrame } from './record-tabs'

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
}: {
  tabs: readonly RecordTabBarItem[]
  label?: string
  /** What medium and expanded show; defaults to `RecordTabs`. */
  regular?: React.ReactNode
  className?: string
}) {
  const compact = useIsCompact()
  const pathname = usePathname()
  if (!compact)
    return regular !== undefined ? (
      <>{regular}</>
    ) : (
      <RecordTabs className={className} tabs={tabs.map(routeTabOf)} />
    )

  const shown = tabs.filter(
    (tab) => !tab.hideUnlessActive || isRouteTabActive(tab, pathname)
  )
  const items: IconTabBarItem[] = shown.map((tab) => ({
    key: tab.href,
    label: tab.label,
    shortLabel: tab.phoneLabel,
    icon: tab.icon,
  }))
  return (
    <RecordTabsFrame className={className}>
      <IconTabBar
        tabs={items}
        activeIndex={shown.findIndex((tab) => isRouteTabActive(tab, pathname))}
        label={label}
        renderTab={(tab, props) => <Link href={tab.key} {...props} />}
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
  }
}

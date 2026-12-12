'use client'

import { RouteTabs } from '@/design-system/data/route-tabs'

// Usage first: "where can work run now" is the question people open Fleet for.
// The URLs stay as they were so links and bookmarks keep working.
const TABS = [
  { label: 'Usage', href: '/fleet/usage' },
  { label: 'Machines', href: '/fleet', exact: true },
  { label: 'Queue', href: '/fleet/queue' },
]

/** The three Fleet pages; a strip that scrolls sideways on a phone. */
export function FleetTabs() {
  return <RouteTabs tabs={TABS} />
}

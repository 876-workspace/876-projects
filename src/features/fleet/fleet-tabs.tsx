'use client'

import { RouteTabs } from '@/design-system/data/route-tabs'

// Usage first: "where can work run now" is the question people open Fleet for.
// The URLs stay as they were so links and bookmarks keep working.
const TABS = [
  {
    label: 'Usage',
    href: '/fleet/usage',
    exact: true,
    module: 'usage-dashboards',
  },
  {
    label: 'History',
    href: '/fleet/usage/history',
    module: 'usage-dashboards',
  },
  { label: 'Machines', href: '/fleet', exact: true, module: 'fleet' },
  { label: 'Queue', href: '/fleet/queue', module: 'fleet' },
]

/** The Fleet pages that are switched on; scrolls sideways on a phone. */
export function FleetTabs({ modules }: { modules: readonly string[] }) {
  return <RouteTabs tabs={TABS.filter((tab) => modules.includes(tab.module))} />
}
